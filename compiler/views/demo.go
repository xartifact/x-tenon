package main

import "os"

func main() {
	data := "榫ABC"
	tail := data[3:6]
	field := tail[1:3]
	n := field[0]
	os.Exit(int(n))
}
