package stream

type Frame struct{ Meta, Body []byte }
type Fault uint8

const (
	OK Fault = iota
	Malformed
	Offline
)

func Decode(x, y []byte, empty, failed bool) (Frame, bool, Fault) {
	if failed {
		return Frame{}, false, Malformed
	}
	if empty {
		return Frame{}, false, OK
	}
	return Frame{x[:2], y[1:4]}, true, OK
}
