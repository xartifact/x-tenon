package main

import "os"

func lookup() (uint64, bool, bool) {
	input := "ABC"
	key := input[0]
	if key < 65 {
		return 0, false, true
	}
	if key == 90 {
		return 0, false, false
	}
	return uint64(input[1]), true, false
}

func main() {
	header, backup := "xy", "K"
	item, present, failed := lookup()
	if failed {
		os.Stderr.WriteString("tenon: err packet.Issue.Bad\n")
		os.Exit(74)
	}
	_ = header
	if !present {
		item = uint64(backup[0])
	}
	os.Exit(int(item))
}
