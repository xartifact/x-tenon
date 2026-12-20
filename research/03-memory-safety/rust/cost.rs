// Safe Rust proxy for a non-concurrent slot table. No allocation inside the timed loops.
use std::{hint::black_box,mem::size_of,time::Instant};
#[repr(C)]
#[derive(Clone,Copy)]
struct Key { index: u32, generation: u32 }
#[repr(C)]
struct Slot { generation: u32, value: u32 }

#[inline(never)]
fn dense(v: &[u32], keys: &[u32]) -> u64 {
    keys.iter().map(|&i| v[i as usize] as u64).sum()
}
#[inline(never)]
fn lookup<const CHECK: bool>(v: &[Slot], keys: &[Key]) -> Option<u64> {
    let mut sum = 0u64;
    for k in keys {
        let s = &v[k.index as usize];
        if CHECK && s.generation != k.generation { return None }
        sum += s.value as u64;
    }
    Some(sum)
}
fn run(n: usize, random: bool) {
    let v: Vec<_> = (0..n as u32).map(|i| i.wrapping_mul(2654435761)).collect();
    let slots: Vec<_> = v.iter().map(|&value| Slot {generation: value.rotate_left(11),value}).collect();
    let mut ids: Vec<_> = (0..n as u32).collect();
    if random {
        let mut seed = 117u64;
        for i in (1..n).rev() {
            seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
            ids.swap(i, (seed >> 32) as usize % (i+1));
        }
    }
    let mut keys: Vec<_> = ids.iter().map(|&index| Key {index,generation: slots[index as usize].generation}).collect();
    keys[0].generation ^= 1;
    assert!(lookup::<true>(&slots,&keys).is_none());
    keys[0].generation ^= 1;
    let expected = dense(&v,&ids);
    let repeats = 4194304/n;
    let mut samples = [vec![],vec![],vec![]];
    for round in 0..=15 {
        for step in 0..3 {
            let mode = (round+step)%3;
            let start = Instant::now();
            for _ in 0..repeats {
                let sum = match mode {
                    0 => dense(black_box(&v),black_box(&ids)),
                    1 => lookup::<false>(black_box(&slots),black_box(&keys)).unwrap(),
                    _ => lookup::<true>(black_box(&slots),black_box(&keys)).unwrap()
                };
                assert_eq!(black_box(sum),expected);
            }
            let ns = start.elapsed().as_nanos() as f64/(n*repeats) as f64;
            if round>0 { samples[mode].push(ns); }
        }
    }
    for (mode, mut row) in samples.into_iter().enumerate() {
        let raw = row.iter().map(|x| format!("{x:.4}")).collect::<Vec<_>>().join(",");
        row.sort_by(f64::total_cmp);
        println!("{n} random={random} mode={mode} median_ns={:.4} samples={raw}",row[7]);
    }
}
fn main() {
    println!("Key={} Slot={} u32={}",size_of::<Key>(),size_of::<Slot>(),size_of::<u32>());
    for n in [4096,1048576] { for random in [false,true] { run(n,random); } }
}
