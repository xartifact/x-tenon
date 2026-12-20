export function source(edit:number){
  // Independent non-inlined functions model many small definitions. One hot slice loop.
  let defs="",calls="";
  for(let i=0;i<192;i++){
    defs+="#[inline(never)] fn f"+i+"(x:u64)->u64 {x.wrapping_mul("+ (i*2+3)+").rotate_left(11)^"+(i==0?edit:i)+"}\n";
    calls+="v=f"+i+"(v);\n";
  }
  return defs+`#[inline(never)] fn batch(mut v:u64)->u64{${calls}v}
#[inline(never)] fn scan(input:&[u32])->u64{
  input.iter().map(|&x|x.wrapping_mul(37).rotate_left(7) as u64).sum()
}
fn main(){
  use std::hint::black_box;
  let data:Vec<u32>=(0..65536u32).map(|i|i.wrapping_mul(2654435761)).collect();
  let mut v=1234567u64;
  for _ in 0..3 {black_box(scan(black_box(&data)));}
  let start=std::time::Instant::now();
  for _ in 0..256 {v=v.wrapping_add(scan(black_box(&data)));}
  let ns=start.elapsed().as_nanos();
  let t=std::time::Instant::now();
  for _ in 0..10000 {v=batch(black_box(v));}
  println!("{} {} {}",v,ns,t.elapsed().as_nanos());
}`;
}
