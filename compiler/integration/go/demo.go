package main

import (
	"demo/scale"
	"demo/stream"
	"os"
)

func inspect(empty, failed bool) uint64 {
	data, prefix := []byte("frame"), []byte("xy")
	item, present, fault := stream.Decode(prefix, data, empty, failed)
	if fault != stream.OK {
		return 91
	}
	if !present {
		return 37
	}
	return scale.Encode(uint64(item.Body[1]))
}
func main() { os.Exit(int(inspect(false, false))) }
