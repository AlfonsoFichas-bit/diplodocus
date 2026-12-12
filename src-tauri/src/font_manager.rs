use crate::error::{AppError, AppResult};
use cosmic_text::fontdb;
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const MAX_FONT_FILE_BYTES: u64 = 32 * 1024 * 1024; // 32 MB

fn extract_first_family_from_db(db: &fontdb::Database) -> Option<String> {
    for face in db.faces() {
        if let Some((name, _)) = face.families.first() {
            let trimmed = name.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    None
}

/// Resuelve las rutas de todas las fuentes .ttf / .otf de estudio empaquetadas con la aplicación,
/// funcionando tanto en `tauri build` (`resource_dir/fonts`) como en `tauri dev` (`../public/fonts`).
pub fn resolve_bundled_font_paths(app: &AppHandle) -> Vec<PathBuf> {
    let mut candidate_dirs: Vec<PathBuf> = Vec::new();
    if let Ok(res_dir) = app.path().resource_dir() {
        candidate_dirs.push(res_dir.join("fonts"));
    }
    candidate_dirs.push(PathBuf::from("../public/fonts"));
    candidate_dirs.push(PathBuf::from("public/fonts"));

    for dir in candidate_dirs {
        if !dir.is_dir() {
            continue;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        let mut found: Vec<PathBuf> = entries
            .filter_map(Result::ok)
            .map(|e| e.path())
            .filter(|p| {
                p.is_file()
                    && p.extension()
                        .and_then(|e| e.to_str())
                        .is_some_and(|ext| {
                            matches!(ext.to_ascii_lowercase().as_str(), "ttf" | "otf" | "ttc")
                        })
            })
            .collect();
        if !found.is_empty() {
            found.sort();
            return found;
        }
    }

    Vec::new()
}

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

/// Extrae el nombre de familia real (tabla OpenType) desde una ruta nativa .ttf / .otf sin copiar bytes por IPC.
#[tauri::command]
pub fn inspect_font_file(path: String) -> AppResult<String> {
    let p = Path::new(&path);
    let meta = fs::metadata(p)?;
    if meta.len() > MAX_FONT_FILE_BYTES {
        return Err(AppError::InvalidInput(
            "El archivo de fuente supera el tamaño máximo permitido (32 MB).".into(),
        ));
    }

    let mut db = fontdb::Database::new();
    db.load_font_file(p)
        .map_err(|e| AppError::InvalidInput(format!("Archivo tipográfico inválido: {e}")))?;

    extract_first_family_from_db(&db).ok_or_else(|| {
        AppError::InvalidInput(
            "No se pudo leer ninguna familia tipográfica válida del archivo.".into(),
        )
    })
}

/// Extrae el nombre de familia real (tabla OpenType) desde bytes crudos (fallback navegador).
#[tauri::command]
pub fn inspect_font_family(request: tauri::ipc::Request<'_>) -> AppResult<String> {
    let bytes = match request.body() {
        tauri::ipc::InvokeBody::Raw(data) => data.to_vec(),
        _ => {
            return Err(AppError::InvalidInput(
                "Se esperaba el archivo de fuente en formato binario.".into(),
            ));
        }
    };

    let mut db = fontdb::Database::new();
    db.load_font_data(bytes);

    extract_first_family_from_db(&db).ok_or_else(|| {
        AppError::InvalidInput(
            "No se pudo leer ninguna familia tipográfica válida del archivo.".into(),
        )
    })
}
