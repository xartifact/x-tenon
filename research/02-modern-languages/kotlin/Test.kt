import app.*
private fun nameOf(user: api.User?) = user?.name

fun main(args: Array<String>) {
    val stage = args.single()
    checkChanging()
    val failures = mutableListOf<String>()
    for ((id, expected) in listOf(1 to "Ada", 2 to "", 0 to null)) {
        if (id == 0 && stage == "base") continue
        val values = mapOf("direct" to direct(id), "guarded" to guarded(id),
            "forward" to nameOf(forward(id)), "box" to Box(api.findUser(id)).read())
        for ((key, value) in values) if (value != expected) failures.add("$key:$id")
    }
    check(unrelated() == "other")
    println("contract failures=$failures unrelated=other")
    check(failures == if (stage == "bad") listOf("direct:0") else emptyList())
}
