package main

import "os"

func main() {
	data := os.Args[1]
	var count uint64
	for range 512 {
		for i := range 16384 {
			if data[i] == 'b' {
				count++
				if count == 251 {
					count = 0
				}
			}
		}
	}
	os.Exit(int(count))
}
