// Single-owner table model: slot reuse must not let an old handle resolve to a new session.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Handle {
    index: u32,
    generation: u32,
}
struct Slot {
    generation: u32,
    events: u64,
}
fn resolve(table: &mut [Slot], handle: Handle) -> Option<&mut u64> {
    let slot = table.get_mut(handle.index as usize)?;
    if slot.generation != handle.generation {
        return None;
    }
    Some(&mut slot.events)
}
fn main() {
    let mut table = [Slot {
        generation: 1,
        events: 0,
    }];
    let a = Handle {
        index: 0,
        generation: 1,
    };
    let b = a;
    *resolve(&mut table, b).unwrap() += 1;
    assert_eq!(resolve(&mut table, a).copied(), Some(1));
    let next = table[0].generation.checked_add(1).unwrap();
    table[0] = Slot {
        generation: next,
        events: 0,
    };
    let c = Handle {
        index: 0,
        generation: next,
    };
    assert_ne!(a, c);
    assert!(resolve(&mut table, a).is_none());
    assert_eq!(resolve(&mut table, c).copied(), Some(0));
    println!(
        "Rust handle_bytes={} same_session=true stale_handle=rejected",
        std::mem::size_of::<Handle>()
    );
}
