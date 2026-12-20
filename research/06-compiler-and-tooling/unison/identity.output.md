``` ucm
scratch/main> project.create-empty lab

  🎉 I've created the project lab.

  🎨 Type `ui` to explore this project's code in your browser.
  🔭 Discover libraries at https://share.unison-lang.org
  📖 Use `help-topic projects` to learn more about projects.

  Write your first Unison code with UCM:

    1. Open scratch.u.
    2. Write some Unison code and save the file.
    3. In UCM, type `update` to save it to your new project.

  🎉 🥳 Happy coding!
```

``` unison
negateBool x = if x then false else true
answer = negateBool true
```

``` ucm :added-by-ucm
  Loading changes detected in scratch.u.

  + answer     : ##Boolean
  + negateBool : ##Boolean -> ##Boolean

  Run `update` to apply these changes to your codebase.
```

``` ucm
lab/main> add

  Done.

lab/main> names negateBool

  'negateBool':
  Hash          Kind   Names
  #h22mi2u6bm   Term   negateBool

lab/main> names answer

  'answer':
  Hash          Kind   Names
  #q4asv06e20   Term   answer

lab/main> move.term negateBool flipped

  Done.

lab/main> names flipped

  'flipped':
  Hash          Kind   Names
  #h22mi2u6bm   Term   flipped
```

``` unison
flipped other = if other then false else true
answer = flipped true
```

``` ucm :added-by-ucm
  Loading changes detected in scratch.u.

  No changes found.
```

``` ucm
lab/main> update

  Done.

lab/main> names flipped

  'flipped':
  Hash          Kind   Names
  #h22mi2u6bm   Term   flipped

lab/main> names answer

  'answer':
  Hash          Kind   Names
  #q4asv06e20   Term   answer
```

``` unison
flipped other = if other then true else false
answer = flipped true
```

``` ucm :added-by-ucm
  Loading changes detected in scratch.u.

  ~ answer  : ##Boolean
  ~ flipped : ##Boolean -> ##Boolean

  ~ (modified)

  Run `update` to apply these changes to your codebase.
```

``` ucm
lab/main> update

  Done.

lab/main> names flipped

  'flipped':
  Hash          Kind   Names
  #rbr5fr30p1   Term   flipped

lab/main> names answer

  'answer':
  Hash          Kind   Names
  #huvn37gdk4   Term   answer

lab/main> view answer

  answer : ##Boolean
  answer = flipped true
```
