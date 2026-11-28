use cosmic_text::fontdb;
use std::collections::BTreeSet;

/// Lista todas las familias tipográficas instaladas en el sistema operativo.
#[tauri::command]
pub async fn list_system_fonts() -> Vec<String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut db = fontdb::Database::new();
        db.load_system_fonts();

        let mut families = BTreeSet::new();
        for face in db.faces() {
            for (name, _) in &face.families {
                let trimmed = name.trim();
                if !trimmed.is_empty() && !trimmed.starts_with('@') {
                    families.insert(trimmed.to_string());
                }
            }
        }

        families.into_iter().collect()
    })
    .await
    .unwrap_or_default()
}

/// Extrae el nombre de familia real (tabla OpenType) de un archivo .ttf / .otf.
#[tauri::command]
pub fn inspect_font_family(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let bytes = match request.body() {
        tauri::ipc::InvokeBody::Raw(data) => data.to_vec(),
        _ => return Err("Se esperaba el archivo de fuente en formato binario.".into()),
    };

    let mut db = fontdb::Database::new();
    db.load_font_data(bytes);

    for face in db.faces() {
        if let Some((name, _)) = face.families.first() {
            let trimmed = name.trim();
            if !trimmed.is_empty() {
                return Ok(trimmed.to_string());
            }
        }
    }

    Err("No se pudo leer ninguna familia tipográfica válida del archivo.".into())
}
