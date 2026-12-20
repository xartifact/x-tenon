package scale

type ranked interface{ rank() uint64 }
type score struct{ points uint64 }

func (s score) rank() uint64           { return s.points }
func (s *score) advance(delta uint64)  { s.points += delta }
func readRank[T ranked](item T) uint64 { return item.rank() }
func Encode(raw uint64) uint64 {
	s := score{raw}
	s.advance(5)
	return readRank(s)
}
