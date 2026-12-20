interface Located { val line: Int; fun required(): Int = 1 }
class Session(var events: Int)
data class Row(override var line: Int, val session: Session): Located { override fun required() = 2; fun helper() = 2 }
sealed interface Issue: Located {
    data class Invalid(override val line: Int): Issue
    data object Missing: Issue { override val line = 0 }
    // ADD_CASE
}
fun label(i: Issue): String = when(i) {
    is Issue.Invalid -> "invalid"
    Issue.Missing -> "missing"
}
fun <T: Located> position(x: T): Int = x.line
fun Located.helper() = 1
fun <T: Located> dispatch(x: T) = x.required() * 10 + x.helper()
fun main() {
    val a = Row(7, Session(0))
    val alias = a
    alias.line = 8
    check(a.line == 8)
    check(a.helper() == 2 && dispatch(a) == 21)
    println("Kotlin concrete-helper=2 generic-helper=1 generic-requirement=2")
    val b = a.copy()
    check(a == b && a !== b)
    b.line = 9
    b.session.events++
    val issue = Issue.Invalid(13)
    check(a.line == 8 && a.session.events == 1 && a.session === b.session)
    check(label(issue) == "invalid" && position(issue) == 13 && position(a) == 8)
    println("Kotlin assignment=alias copy=independent-field shared-session=true row=8 issue=13")
}
