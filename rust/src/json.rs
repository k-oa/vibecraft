//! Just enough JSON to read the settings that JavaScript hands over (shared/worldgen/Terrain.js, `settings`).
pub enum J { Null, Bool(bool), Num(f64), Str, Arr(Vec<J>), Obj(Vec<(String, J)>) }
static NULL: J = J::Null;
impl J {
    pub fn parse(s: &str) -> J { let b = s.as_bytes(); let mut i = 0; value(b, &mut i) }
    pub fn get(&self, k: &str) -> &J { if let J::Obj(o) = self { for (n, v) in o { if n == k { return v; } } } &NULL }
    pub fn is(&self) -> bool { !matches!(self, J::Null | J::Bool(false)) && !matches!(self, J::Num(n) if *n == 0.0) }
    pub fn num(&self) -> f64 { match self { J::Num(n) => *n, J::Bool(true) => 1.0, _ => 0.0 } }
    pub fn int(&self) -> i32 { self.num() as i32 }
    pub fn n(&self, k: &str) -> f64 { self.get(k).num() }
    pub fn i(&self, k: &str) -> i32 { self.get(k).int() }
    pub fn arr(&self) -> &[J] { if let J::Arr(a) = self { a } else { &[] } }
    pub fn list(&self, k: &str) -> Vec<f64> { self.get(k).arr().iter().map(|x| x.num()).collect() }
    pub fn pair(&self, k: &str) -> [f64; 2] { let a = self.get(k).arr(); [a[0].num(), a[1].num()] }
}
fn ws(b: &[u8], i: &mut usize) { while *i < b.len() && b[*i] <= b' ' { *i += 1; } }
fn string(b: &[u8], i: &mut usize) -> String { *i += 1; let a = *i; while b[*i] != b'"' { *i += if b[*i] == b'\\' { 2 } else { 1 }; } let s = String::from_utf8_lossy(&b[a..*i]).into_owned(); *i += 1; s }
fn value(b: &[u8], i: &mut usize) -> J {
    ws(b, i);
    match b[*i] {
        b'{' => { let mut o = vec![]; *i += 1; loop { ws(b, i); if b[*i] == b'}' { *i += 1; return J::Obj(o); } if b[*i] == b',' { *i += 1; continue; } let k = string(b, i); ws(b, i); *i += 1; o.push((k, value(b, i))); } }
        b'[' => { let mut a = vec![]; *i += 1; loop { ws(b, i); if b[*i] == b']' { *i += 1; return J::Arr(a); } if b[*i] == b',' { *i += 1; continue; } a.push(value(b, i)); } }
        b'"' => { string(b, i); J::Str }, b't' => { *i += 4; J::Bool(true) } b'f' => { *i += 5; J::Bool(false) } b'n' => { *i += 4; J::Null }
        _ => { let a = *i; while *i < b.len() && !matches!(b[*i], b',' | b'}' | b']' | b' ' | b'\n') { *i += 1; } J::Num(std::str::from_utf8(&b[a..*i]).unwrap().parse().unwrap()) }
    }
}
