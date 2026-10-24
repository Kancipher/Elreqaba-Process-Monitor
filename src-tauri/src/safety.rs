use std::fs;
use sysinfo::{Pid, System};

pub fn valid_pid(pid: u32) -> bool { pid > 1 && pid <= i32::MAX as u32 && pid != std::process::id() }
pub fn control_enabled() -> Result<(), String> {
    if std::env::var("ELREQABA_ALLOW_CONTROL").as_deref() != Ok("1") { return Err("Read-only mode; set ELREQABA_ALLOW_CONTROL=1 explicitly to enable actions".into()); }
    if users::get_effective_uid() == 0 || users::get_current_uid() != users::get_effective_uid() { return Err("Process control is disabled for root or changed credentials".into()); }
    Ok(())
}
pub fn guard_process(pid: u32, expected_start: Option<u64>) -> Result<(), String> {
    control_enabled()?;
    if !valid_pid(pid) { return Err("Invalid, protected, or own PID".into()); }
    let status = fs::read_to_string(format!("/proc/{pid}/status")).map_err(|_| "Process is unavailable")?;
    let uids = status.lines().find_map(|line| line.strip_prefix("Uid:")).ok_or("No owner information")?;
    let own = users::get_current_uid();
    if !uids.split_whitespace().all(|uid| uid.parse::<u32>() == Ok(own)) { return Err("Only same-user processes can be controlled".into()); }
    if let Some(start) = expected_start {
        let system = System::new_all();
        if system.process(Pid::from_u32(pid)).map(|p| p.start_time()) != Some(start) { return Err("Process changed; refresh before acting".into()); }
    }
    Ok(())
}
pub fn csv_cell(value: &str) -> String {
    let value = if value.starts_with(['=', '+', '-', '@', '\t', '\r', '\n']) { format!("'{value}") } else { value.to_string() };
    format!("\"{}\"", value.replace('"', "\"\""))
}
pub fn nice_from_stat(stat: &str) -> Option<i32> { stat.rsplit_once(')')?.1.split_whitespace().nth(16)?.parse().ok() }
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn reject_process_groups_wrapping_and_protected_pids() { for p in [0, 1, u32::MAX, i32::MAX as u32 + 1, std::process::id()] { assert!(!valid_pid(p)); } assert!(valid_pid(2000)); }
    #[test] fn csv_quotes_names_and_neutralizes_formulas() { assert_eq!(csv_cell("a,\"b"), "\"a,\"\"b\""); assert_eq!(csv_cell("=HYPERLINK()"), "\"'=HYPERLINK()\""); assert_eq!(csv_cell("line\nbreak"), "\"line\nbreak\""); }
    #[test] fn proc_stat_handles_spaces_and_parentheses_in_names() { let fields = (0..20).map(|i| if i == 16 { "7".into() } else { "0".into() }).collect::<Vec<String>>().join(" "); assert_eq!(nice_from_stat(&format!("123 (name with ) spaces) {fields}")), Some(7)); assert_eq!(nice_from_stat("bad"), None); }
}
