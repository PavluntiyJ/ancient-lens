//! Public Steam identity, independent of a statistics provider's profile snapshot.
use crate::store::{account_id, now, Result};
use serde::Deserialize;
use serde_json::{json, Value};

pub const TTL: i64 = 15 * 60 * 1000;
pub const LIMIT: usize = 512 * 1024;

#[derive(Deserialize)]
struct Profile {
    #[serde(rename = "steamID64")]
    id: String,
    #[serde(rename = "steamID")]
    name: String,
    #[serde(rename = "avatarFull")]
    avatar: String,
}

fn avatar_url(value: &str) -> bool {
    reqwest::Url::parse(value).is_ok_and(|url| {
        url.scheme() == "https"
            && url.username().is_empty()
            && url.password().is_none()
            && url.port().is_none()
            && matches!(
                url.host_str(),
                Some(
                    "avatars.steamstatic.com"
                        | "avatars.fastly.steamstatic.com"
                        | "avatars.akamai.steamstatic.com"
                        | "avatars.cloudflare.steamstatic.com"
                        | "avatars.steamcommunity.com"
                )
            )
    })
}

pub fn validate(value: &Value, id: &str) -> bool {
    value["avatar"].as_str().is_some_and(avatar_url) && identity(value, id)
}

/// A synthetic identity for isolated screenshots and demos. The avatar may also be empty:
/// the page then draws its own placeholder, so a capture loads nothing from Steam.
pub fn validate_fixture(value: &Value, id: &str) -> bool {
    value["avatar"]
        .as_str()
        .is_some_and(|avatar| avatar.is_empty() || avatar_url(avatar))
        && identity(value, id)
}

fn identity(value: &Value, id: &str) -> bool {
    value["accountId"] == id
        && value["source"] == "Steam Community"
        && value["name"]
            .as_str()
            .is_some_and(|name| !name.trim().is_empty() && name.len() <= 200)
        && value["fetchedAt"]
            .as_str()
            .is_some_and(|at| chrono::DateTime::parse_from_rfc3339(at).is_ok())
}

pub fn parse(xml: &str, input: &str) -> Result<Value> {
    let id = account_id(input)?;
    if xml.len() > LIMIT || xml.contains("<!DOCTYPE") || xml.contains("<!ENTITY") {
        return Err("Invalid Steam profile response".into());
    }
    let profile: Profile =
        quick_xml::de::from_str(xml).map_err(|_| "Steam profile identity is unavailable")?;
    if profile.id != (id.parse::<u64>().unwrap() + 76561197960265728).to_string() {
        return Err("Steam profile identity did not match the requested account".into());
    }
    let value = json!({"accountId":id,"name":profile.name.trim(),"avatar":profile.avatar,"source":"Steam Community","fetchedAt":now(),"stale":false});
    if !validate(&value, &id) {
        return Err("Invalid Steam profile identity".into());
    }
    Ok(value)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn xml() -> String {
        "<profile><steamID64>76561197960265851</steamID64><steamID><![CDATA[New name <3 & friends]]></steamID><avatarFull>https://avatars.steamstatic.com/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa_full.jpg</avatarFull></profile>".into()
    }
    #[test]
    fn parses_current_identity_without_statistic_fields() {
        let value = parse(&xml(), "123").unwrap();
        assert_eq!(value["name"], "New name <3 & friends");
        assert_eq!(value["accountId"], "123");
        assert!(value.get("rank_tier").is_none());
    }
    #[test]
    fn only_isolated_fixtures_may_leave_the_avatar_empty() {
        let mut value = parse(&xml(), "123").unwrap();
        assert!(validate(&value, "123") && validate_fixture(&value, "123"));
        value["avatar"] = json!("");
        assert!(!validate(&value, "123"));
        assert!(validate_fixture(&value, "123"));
        value["avatar"] = json!("http://localhost/avatar.png");
        assert!(!validate_fixture(&value, "123"));
        value["avatar"] = json!("");
        value["name"] = json!(" ");
        assert!(!validate_fixture(&value, "123"));
    }
    #[test]
    fn rejects_other_accounts_missing_identity_and_untrusted_avatars() {
        assert!(parse(&xml(), "456").is_err());
        assert!(parse("<profile><error>Unavailable</error></profile>", "123").is_err());
        assert!(parse(
            &xml().replace("avatars.steamstatic.com", "example.com"),
            "123"
        )
        .is_err());
        assert!(parse(&format!("<!DOCTYPE profile>{}", xml()), "123").is_err());
        assert!(parse(&"x".repeat(LIMIT + 1), "123").is_err());
    }

    mod proptests {
        use super::*;
        use proptest::prelude::*;

        const ALLOWED_HOSTS: [&str; 5] = [
            "avatars.steamstatic.com",
            "avatars.fastly.steamstatic.com",
            "avatars.akamai.steamstatic.com",
            "avatars.cloudflare.steamstatic.com",
            "avatars.steamcommunity.com",
        ];

        fn avatar_candidate() -> impl Strategy<Value = (String, bool, bool)> {
            let scheme = prop_oneof![
                Just(("https", true)),
                Just(("http", false)),
                Just(("ftp", false)),
                Just(("javascript", false)),
            ];
            let userinfo = prop_oneof![
                Just(("", true)),
                Just(("user@", false)),
                Just(("user:pass@", false)),
            ];
            let host = prop_oneof![
                Just(("avatars.steamstatic.com", true)),
                Just(("avatars.fastly.steamstatic.com", true)),
                Just(("avatars.akamai.steamstatic.com", true)),
                Just(("avatars.cloudflare.steamstatic.com", true)),
                Just(("avatars.steamcommunity.com", true)),
                Just(("avatars.steamstatic.com.evil.invalid", false)),
                Just(("evil.avatars.steamstatic.com", false)),
                Just(("steamstatic.com", false)),
                Just(("127.0.0.1", false)),
                Just(("localhost", false)),
                Just(("example.invalid", false)),
            ];
            let port = prop_oneof![
                Just(("", true)),
                Just((":8080", false)),
                Just((":8443", false)),
            ];
            let path = prop_oneof![
                Just("/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa_full.jpg"),
                Just("/avatars.steamstatic.com/avatar.jpg"),
                Just(""),
            ];
            (scheme, userinfo, host, port, path).prop_map(
                |((scheme, s_ok), (user, u_ok), (host, h_ok), (port, p_ok), path)| {
                    let url = format!("{scheme}://{user}{host}{port}{path}");
                    let valid = s_ok && u_ok && h_ok && p_ok && ALLOWED_HOSTS.contains(&host);
                    (url, valid, false)
                },
            )
        }

        proptest! {
            #![proptest_config(ProptestConfig::with_cases(256))]

            #[test]
            fn avatar_allowlist_and_fixture_validation(
                case in prop_oneof![
                    avatar_candidate(),
                    Just((String::new(), false, true)),
                ]
            ) {
                let (url, valid_live, valid_fixture_only) = case;
                let value = json!({
                    "accountId": "123",
                    "name": "Synthetic Player",
                    "avatar": url,
                    "source": "Steam Community",
                    "fetchedAt": "2026-10-23T20:00:00.000Z",
                });
                prop_assert_eq!(validate(&value, "123"), valid_live);
                prop_assert_eq!(validate_fixture(&value, "123"), valid_live || valid_fixture_only);
            }

            #[test]
            fn parse_rejects_mismatched_steam_id_and_xml_directives(
                req_id in 1u64..=999_999,
                delta in 1u64..=10_000,
                directive in prop_oneof![
                    Just("<!DOCTYPE profile>"),
                    Just("<!ENTITY x \"y\">"),
                ],
                extra_len in 1usize..=4096,
            ) {
                let xml_id = req_id + delta;
                let steam64_mismatch = xml_id + 76561197960265728;
                let mismatch_xml = format!(
                    "<profile><steamID64>{steam64_mismatch}</steamID64><steamID>Player</steamID><avatarFull>https://avatars.steamstatic.com/a_full.jpg</avatarFull></profile>"
                );
                prop_assert!(parse(&mismatch_xml, &req_id.to_string()).is_err());

                let steam64_match = req_id + 76561197960265728;
                let injected_xml = format!(
                    "{directive}<profile><steamID64>{steam64_match}</steamID64><steamID>Player</steamID><avatarFull>https://avatars.steamstatic.com/a_full.jpg</avatarFull></profile>"
                );
                prop_assert!(parse(&injected_xml, &req_id.to_string()).is_err());

                let oversized = "x".repeat(LIMIT + extra_len);
                prop_assert!(parse(&oversized, &req_id.to_string()).is_err());
            }
        }
    }
}
