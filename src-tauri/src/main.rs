// 릴리스 빌드에서 Windows 콘솔 창이 함께 뜨지 않도록 함
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    my_personal_doc_lib::run()
}
