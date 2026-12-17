//! Tsek's checking core, in Rust.
//!
//! This is a port of `frontend/src/core` (sheet layout, bubble reading,
//! scoring and item analysis) that gives the same answers as the TypeScript
//! code. The web app runs it as WebAssembly in a worker (see `ffi`); a phone
//! app can link it natively later.

pub mod ffi;
pub mod js;
pub mod layout;
pub mod omr;
pub mod scoring;
pub mod stats;
pub mod types;
