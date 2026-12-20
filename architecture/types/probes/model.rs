use std::{cell::Cell, rc::Rc};
trait Located {
    fn line(&self) -> u64;
    fn required(&self) -> u64 {
        1
    }
}
#[derive(Clone)]
struct Row {
    line: u64,
    session: Rc<Cell<u64>>,
}
impl Row {
    fn helper(&self) -> u64 {
        2
    }
}
impl Located for Row {
    fn required(&self) -> u64 {
        2
    }
    fn line(&self) -> u64 {
        self.line
    }
}
enum Issue {
    Invalid(u64),
    Missing,
    // ADD_CASE
}
impl Located for Issue {
    fn line(&self) -> u64 {
        match self {
            Self::Invalid(n) => *n,
            Self::Missing => 0,
        }
    }
}
fn position<T: Located>(x: &T) -> u64 {
    x.line()
}
trait Helper {
    fn helper(&self) -> u64 {
        1
    }
}
impl<T: Located> Helper for T {}
fn dispatch<T: Located>(x: &T) -> u64 {
    x.required() * 10 + x.helper()
}
fn main() {
    let a = Row {
        line: 7,
        session: Rc::new(Cell::new(0)),
    };
    assert_eq!((a.helper(), dispatch(&a)), (2, 21));
    println!("Rust concrete-helper=2 generic-helper=1 generic-requirement=2");
    let mut b = a.clone();
    b.line = 9;
    b.session.set(1);
    assert!(Rc::ptr_eq(&a.session, &b.session));
    assert_eq!((a.line, a.session.get()), (7, 1));
    assert_eq!(
        (
            position(&a),
            position(&Issue::Invalid(13)),
            position(&Issue::Missing)
        ),
        (7, 13, 0)
    );
    println!("Rust assignment=move clone=independent-field shared-session=true row=7 issue=13");
}
