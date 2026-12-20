#[allow(dead_code)]
pub struct Frame<'a, 'b> {
    pub meta: &'a [u8],
    pub body: &'b [u8],
}
#[allow(dead_code)]
pub enum Fault {
    Malformed,
    Offline,
}
pub fn decode<'a, 'b>(
    x: &'a [u8],
    y: &'b [u8],
    empty: bool,
    failed: bool,
) -> Result<Option<Frame<'a, 'b>>, Fault> {
    if failed {
        return Err(Fault::Malformed);
    }
    if empty {
        return Ok(None);
    }
    Ok(Some(Frame {
        meta: &x[..2],
        body: &y[1..4],
    }))
}
