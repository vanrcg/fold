mod migrations;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:fold.db", migrations::get_migrations())
                .build(),
        )
        .run(tauri::generate_context!())
        .expect("error while running Fold desktop application");
}
