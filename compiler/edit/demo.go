package main

import "os"

func main() {
	data := []byte("榫ABC")
	tail := data[3:6]
	field := tail[1:2]
	data[3] = field[0]
	_ = field[0]
	data[4] = 0
	next := data
	os.Exit(int(next[3]) + int(next[4]))
}
