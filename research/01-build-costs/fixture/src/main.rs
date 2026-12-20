use sha2::{Digest, Sha256};
fn tag() -> u8 { 10 }
fn main() {
    let data = [tag(); 65536];
    println!("{:x}", Sha256::digest(data));
}
