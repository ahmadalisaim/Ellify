// Verify exactly the installer bytes with the same Minisign implementation used by Tauri.
// Usage: rustc with base64 and minisign_verify externs, then run with installer, signature,
// and public-key paths. No private key or personal data needed.
use base64::{Engine,engine::general_purpose::STANDARD};
fn decode(s:&str)->String{String::from_utf8(STANDARD.decode(s.trim()).expect("base64")).expect("utf8")}
fn main(){
 let args:Vec<_>=std::env::args_os().collect();
 assert_eq!(args.len(),4);
 let data=std::fs::read(&args[1]).unwrap();
 let p=minisign_verify::PublicKey::decode(&decode(&std::fs::read_to_string(&args[3]).unwrap())).unwrap();
 let sig=minisign_verify::Signature::decode(&decode(&std::fs::read_to_string(&args[2]).unwrap())).unwrap();
 p.verify(&data,&sig,true).expect("release signature");
 let mut changed=data.clone();changed[0]^=1;assert!(p.verify(&changed,&sig,true).is_err());
 println!("Installer signature verified and altered payload rejected.");
}
