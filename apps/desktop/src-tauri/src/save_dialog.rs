//! Native Windows Save File dialog via `comdlg32::GetSaveFileNameW`.
//! Avoids spawning PowerShell or offscreen WinForms helper forms and guarantees
//! the picker opens modally on top of Iris with extension filters and default ext.

#[cfg(windows)]
mod win {
    use std::ffi::c_void;
    use std::path::PathBuf;

    const OFN_OVERWRITEPROMPT: u32 = 0x0000_0002;
    const OFN_NOCHANGEDIR: u32 = 0x0000_0008;
    const OFN_PATHMUSTEXIST: u32 = 0x0000_0800;
    const OFN_EXPLORER: u32 = 0x0008_0000;

    #[repr(C)]
    pub struct OpenFileNameW {
        pub l_struct_size: u32,
        pub hwnd_owner: isize,
        pub h_instance: isize,
        pub lpstr_filter: *const u16,
        pub lpstr_custom_filter: *mut u16,
        pub n_max_cust_filter: u32,
        pub n_filter_index: u32,
        pub lpstr_file: *mut u16,
        pub n_max_file: u32,
        pub lpstr_file_title: *mut u16,
        pub n_max_file_title: u32,
        pub lpstr_initial_dir: *const u16,
        pub lpstr_title: *const u16,
        pub flags: u32,
        pub n_file_offset: u16,
        pub n_file_extension: u16,
        pub lpstr_def_ext: *const u16,
        pub l_cust_data: isize,
        pub lpfn_hook: isize,
        pub lp_template_name: *const u16,
        pub pv_reserved: *mut c_void,
        pub dw_reserved: u32,
        pub flags_ex: u32,
    }

    #[link(name = "comdlg32")]
    extern "system" {
        fn GetSaveFileNameW(lpofn: *mut OpenFileNameW) -> i32;
        fn CommDlgExtendedError() -> u32;
    }

    fn wide_z(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    pub fn filter_for_name(name: &str) -> (String, String) {
        let ext = std::path::Path::new(name)
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let label = match ext.as_str() {
            "png" => "PNG Image (*.png)\0*.png\0All Files (*.*)\0*.*\0\0",
            "svg" => "SVG Image (*.svg)\0*.svg\0All Files (*.*)\0*.*\0\0",
            "pdf" => "PDF Document (*.pdf)\0*.pdf\0All Files (*.*)\0*.*\0\0",
            "pptx" => "PowerPoint (*.pptx)\0*.pptx\0All Files (*.*)\0*.*\0\0",
            "xlsx" => "Excel Spreadsheet (*.xlsx)\0*.xlsx\0All Files (*.*)\0*.*\0\0",
            "docx" => "Word Document (*.docx)\0*.docx\0All Files (*.*)\0*.*\0\0",
            "csv" => "CSV File (*.csv)\0*.csv\0All Files (*.*)\0*.*\0\0",
            "html" | "htm" => "HTML Document (*.html)\0*.html\0All Files (*.*)\0*.*\0\0",
            "json" => "JSON File (*.json)\0*.json\0All Files (*.*)\0*.*\0\0",
            "md" => "Markdown (*.md)\0*.md\0All Files (*.*)\0*.*\0\0",
            _ => "All Files (*.*)\0*.*\0\0",
        };
        (label.to_string(), ext)
    }

    pub fn pick_save_path(owner_hwnd: isize, suggested_name: &str) -> Result<Option<PathBuf>, String> {
        let dl_dir = std::env::var_os("USERPROFILE")
            .map(|h| PathBuf::from(h).join("Downloads"))
            .unwrap_or_else(std::env::temp_dir);
        let _ = std::fs::create_dir_all(&dl_dir);

        let (filter_raw, def_ext) = filter_for_name(suggested_name);
        let filter_w: Vec<u16> = filter_raw.encode_utf16().collect();
        let def_ext_w = wide_z(&def_ext);
        let dir_w = wide_z(&dl_dir.display().to_string());
        let title_w = wide_z("Save Iris Export");

        let mut file_buf = vec![0u16; 1024];
        for (i, unit) in suggested_name.encode_utf16().take(file_buf.len() - 1).enumerate() {
            file_buf[i] = unit;
        }

        let mut ofn = OpenFileNameW {
            l_struct_size: std::mem::size_of::<OpenFileNameW>() as u32,
            hwnd_owner: owner_hwnd,
            h_instance: 0,
            lpstr_filter: filter_w.as_ptr(),
            lpstr_custom_filter: std::ptr::null_mut(),
            n_max_cust_filter: 0,
            n_filter_index: 1,
            lpstr_file: file_buf.as_mut_ptr(),
            n_max_file: file_buf.len() as u32,
            lpstr_file_title: std::ptr::null_mut(),
            n_max_file_title: 0,
            lpstr_initial_dir: dir_w.as_ptr(),
            lpstr_title: title_w.as_ptr(),
            flags: OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST | OFN_EXPLORER | OFN_NOCHANGEDIR,
            n_file_offset: 0,
            n_file_extension: 0,
            lpstr_def_ext: if def_ext.is_empty() { std::ptr::null() } else { def_ext_w.as_ptr() },
            l_cust_data: 0,
            lpfn_hook: 0,
            lp_template_name: std::ptr::null(),
            pv_reserved: std::ptr::null_mut(),
            dw_reserved: 0,
            flags_ex: 0,
        };

        let ok = unsafe { GetSaveFileNameW(&mut ofn) };
        if ok != 0 {
            let end = file_buf.iter().position(|&c| c == 0).unwrap_or(file_buf.len());
            let picked = String::from_utf16_lossy(&file_buf[..end]).trim().to_string();
            return Ok(if picked.is_empty() { None } else { Some(PathBuf::from(picked)) });
        }
        let err = unsafe { CommDlgExtendedError() };
        if err == 0 {
            Ok(None)
        } else {
            Err(format!("Windows save dialog failed (error 0x{err:04x})"))
        }
    }

    #[cfg(test)]
    mod tests {
        use super::{filter_for_name, OpenFileNameW};

        #[test]
        fn open_file_name_matches_win64_abi_size() {
            #[cfg(target_pointer_width = "64")]
            assert_eq!(std::mem::size_of::<OpenFileNameW>(), 152);
        }

        #[test]
        fn builds_extension_filter_and_default_ext() {
            let (f, ext) = filter_for_name("Puerto-Rico-GDP-2026-12-26_22-50-00.png");
            assert!(f.contains("*.png"));
            assert_eq!(ext, "png");
            let (p, pext) = filter_for_name("deck.pptx");
            assert!(p.contains("*.pptx"));
            assert_eq!(pext, "pptx");
        }
    }
}

#[cfg(windows)]
pub use win::pick_save_path;
