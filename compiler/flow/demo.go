package main

import "os"

func start() byte {
	input := "ABC"
	header := "xy"
	field := input[1:2]
	key := input[0]
	if key < 65 {
		return 11
	}
	if key == 65 {
		moved := header
		_ = moved[0]
	}
	suffix := "!"
	_ = suffix[0]
	return field[0]
}

func main() {
	os.Exit(int(start()))
}
