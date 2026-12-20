// The ? conversion requires no implementation of std::error::Error.
#[derive(Debug, PartialEq)]
enum Db {
    Timeout,
}
#[derive(Debug, PartialEq)]
enum Network {
    Timeout,
}
#[derive(Debug, PartialEq)]
enum Startup {
    Storage(Db),
    Connection(Network),
}
impl From<Db> for Startup {
    fn from(e: Db) -> Self {
        Self::Storage(e)
    }
}
impl From<Network> for Startup {
    fn from(e: Network) -> Self {
        Self::Connection(e)
    }
}
fn init(db: Result<(), Db>, net: Result<(), Network>) -> Result<(), Startup> {
    db?;
    net?;
    Ok(())
}
fn main() {
    assert_eq!(
        init(Err(Db::Timeout), Ok(())),
        Err(Startup::Storage(Db::Timeout))
    );
    assert_eq!(
        init(Ok(()), Err(Network::Timeout)),
        Err(Startup::Connection(Network::Timeout))
    );
    assert_eq!(init(Ok(()), Ok(())), Ok(()));
    println!("3 paths passed without a common Error implementation");
}
