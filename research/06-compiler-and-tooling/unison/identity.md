```ucm
scratch/main> project.create-empty lab
```

```unison
negateBool x = if x then false else true
answer = negateBool true
```

```ucm
lab/main> add
lab/main> names negateBool
lab/main> names answer
lab/main> move.term negateBool flipped
lab/main> names flipped
```

```unison
flipped other = if other then false else true
answer = flipped true
```

```ucm
lab/main> update
lab/main> names flipped
lab/main> names answer
```

```unison
flipped other = if other then true else false
answer = flipped true
```

```ucm
lab/main> update
lab/main> names flipped
lab/main> names answer
lab/main> view answer
```
