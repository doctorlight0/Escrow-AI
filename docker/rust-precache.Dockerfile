FROM rust@sha256:38bc5a86d998772d4aec2348656ed21438d20fcdce2795b56ca434cf21430d89
ENV CARGO_HOME=/usr/local/cargo
RUN mkdir -p /precache/src && cd /precache && \
    printf '[package]\nname = "precache"\nversion = "0.1.0"\nedition = "2021"\n\n[lib]\ncrate-type = ["cdylib"]\n\n[dependencies]\nsoroban-sdk = "22.0.0"\n\n[dev-dependencies]\nsoroban-sdk = { version = "22.0.0", features = ["testutils"] }\n' > Cargo.toml && \
    printf 'use soroban_sdk::{contract, contracterror, contractimpl, contracttype, Address, Env};\n#[contracterror] #[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)] #[repr(u32)] pub enum E { Invalid = 1, NotInitialized = 2 }\n#[contracttype] pub struct S { pub a: Address, pub amount: i128 }\n#[contracttype] pub enum D { State }\n#[contract] pub struct C;\n#[contractimpl] impl C { pub fn init(env: Env, a: Address, amt: i128) -> Result<(), E> { if amt <= 0 { return Err(E::Invalid); } a.require_auth(); env.storage().instance().set(&D::State, &S { a, amount: amt }); Ok(()) } pub fn get(env: Env) -> Result<S, E> { env.storage().instance().get(&D::State).ok_or(E::NotInitialized) } }\n' > src/lib.rs && \
    printf 'use super::*; use soroban_sdk::{testutils::Address as _, Address, Env}; #[test] fn t() { let env = Env::default(); env.mock_all_auths(); let c = CClient::new(&env, &env.register(C, ())); let a = Address::generate(&env); c.init(&a, &1000); assert_eq!(c.get().amount, 1000); }\n' > src/test.rs && \
    cargo build --release 2>&1 | tail -2 && \
    chmod -R a+rX /usr/local/cargo/registry && \
    echo "PRECACHE BUILD OK"
