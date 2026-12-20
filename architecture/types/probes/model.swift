protocol Located {
    var line: Int { get }
    func requiredValue() -> Int
}
extension Located {
    func requiredValue() -> Int { 1 }
    func helper() -> Int { 1 }
}
final class Session { var events = 0 }
struct Row: Located {
    var line: Int
    let session: Session
    func requiredValue() -> Int { 2 }
    func helper() -> Int { 2 }
}
enum Issue: Error, Located {
    case invalid(Int), missing
    // ADD_CASE
    var line: Int {
        switch self {
        case .invalid(let n): return n
        case .missing: return 0
        }
    }
}
func position<T: Located>(_ value: T) -> Int { value.line }
let a = Row(line: 7, session: Session())
var b = a
b.line = 9
b.session.events += 1
precondition(a.line == 7 && a.session === b.session && a.session.events == 1)
precondition(position(a) == 7 && position(Issue.invalid(13)) == 13)
print("Swift assignment=independent-field shared-session=true row=7 issue=13")

func dispatch<T: Located>(_ x: T) -> Int { x.requiredValue() * 10 + x.helper() }
precondition(a.helper() == 2 && dispatch(a) == 21)
print("Swift concrete-helper=2 generic-helper=1 generic-requirement=2")
