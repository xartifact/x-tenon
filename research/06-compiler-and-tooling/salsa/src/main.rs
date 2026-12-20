use salsa::Setter;
use std::cell::RefCell;
thread_local! { static TRACE: RefCell<Vec<&'static str>> = const { RefCell::new(Vec::new()) }; }
fn mark(s: &'static str) {
    TRACE.with_borrow_mut(|v| v.push(s));
}
fn take() -> Vec<&'static str> {
    TRACE.with_borrow_mut(std::mem::take)
}

#[salsa::db]
#[derive(Clone, Default)]
struct Db {
    storage: salsa::Storage<Self>,
}
#[salsa::db]
impl salsa::Database for Db {}

#[salsa::input]
struct Source {
    #[returns(ref)]
    text: String,
    inline: bool,
    target: u32,
    policy: u32,
}
// A deliberately tiny record: signature | effects | guarantee | body // trivia
#[salsa::tracked]
fn parse(db: &dyn salsa::Database, s: Source) -> Vec<String> {
    mark("parse");
    let text = s.text(db).split("//").next().unwrap();
    let parts: Vec<_> = text.split('|').map(|x| x.trim().to_string()).collect();
    assert_eq!(parts.len(), 4);
    parts
}
#[salsa::tracked]
fn sig(db: &dyn salsa::Database, s: Source) -> String {
    mark("sig");
    parse(db, s)[0].clone()
}
#[salsa::tracked]
fn effects(db: &dyn salsa::Database, s: Source) -> String {
    mark("effects");
    parse(db, s)[1].clone()
}
#[salsa::tracked]
fn guarantee(db: &dyn salsa::Database, s: Source) -> String {
    mark("guarantee");
    parse(db, s)[2].clone()
}
#[salsa::tracked]
fn body(db: &dyn salsa::Database, s: Source) -> String {
    mark("body");
    parse(db, s)[3].clone()
}
#[salsa::tracked]
fn type_client(db: &dyn salsa::Database, s: Source) -> String {
    mark("type-client");
    format!("{}/{}", sig(db, s), effects(db, s))
}
#[salsa::tracked]
fn proof_key(db: &dyn salsa::Database, s: Source) -> String {
    mark("proof-key");
    format!(
        "{}/{}/{}",
        type_client(db, s),
        guarantee(db, s),
        s.policy(db)
    )
}
#[salsa::tracked]
fn own_key(db: &dyn salsa::Database, s: Source) -> String {
    mark("own-key");
    format!("{}/{}", proof_key(db, s), body(db, s))
}
#[salsa::tracked]
fn obj_key(db: &dyn salsa::Database, s: Source) -> String {
    mark("obj-key");
    format!("{}/{}/{}", sig(db, s), body(db, s), s.target(db))
}
#[salsa::tracked]
fn client_key(db: &dyn salsa::Database, s: Source) -> String {
    mark("client-key");
    let dep = if *s.inline(db) {
        obj_key(db, s)
    } else {
        sig(db, s)
    };
    format!("{}/{}/{}", dep, s.inline(db), s.target(db))
}
fn query(db: &Db, s: Source) -> [String; 5] {
    [
        type_client(db, s).clone(),
        proof_key(db, s).clone(),
        own_key(db, s).clone(),
        obj_key(db, s).clone(),
        client_key(db, s).clone(),
    ]
}
fn main() {
    let mut db = Db::default();
    let base = "u32|pure|rollback|A";
    let s = Source::new(&db, base.to_string(), false, 1, 1);
    let cases = [
        ("cold", base, false, 1, 1, "11111"),
        ("warm", base, false, 1, 1, "00000"),
        (
            "comment",
            "u32|pure|rollback|A // edit",
            false,
            1,
            1,
            "00000",
        ),
        ("body", "u32|pure|rollback|B", false, 1, 1, "00110"),
        ("contract", "u32|pure|weak|B", false, 1, 1, "01100"),
        ("effect", "u32|net|weak|B", false, 1, 1, "11100"),
        ("signature", "u64|net|weak|B", false, 1, 1, "11111"),
        ("inline-on", "u64|net|weak|B", true, 1, 1, "00001"),
        ("inlined-body", "u64|net|weak|C", true, 1, 1, "00111"),
        ("target", "u64|net|weak|C", true, 2, 1, "00011"),
        ("policy", "u64|net|weak|C", true, 2, 2, "01100"),
        ("inline-off", "u64|net|weak|C", false, 2, 2, "00001"),
        ("detached", "u64|net|weak|D", false, 2, 2, "00110"),
    ];
    for (name, text, inline, target, policy, expected) in cases {
        if s.text(&db) != text {
            s.set_text(&mut db).to(text.into());
        }
        if *s.inline(&db) != inline {
            s.set_inline(&mut db).to(inline);
        }
        if *s.target(&db) != target {
            s.set_target(&mut db).to(target);
        }
        if *s.policy(&db) != policy {
            s.set_policy(&mut db).to(policy);
        }
        let got = query(&db, s);
        let trace = take();
        let bits: String = [
            "type-client",
            "proof-key",
            "own-key",
            "obj-key",
            "client-key",
        ]
        .map(|k| if trace.contains(&k) { '1' } else { '0' })
        .iter()
        .collect();
        println!("{name:14} {bits} {}", trace.join(","));
        assert_eq!(bits, expected);
        let clean = Db::default();
        assert_eq!(
            got,
            query(
                &clean,
                Source::new(&clean, text.to_string(), inline, target, policy)
            )
        );
        take();
    }
}
