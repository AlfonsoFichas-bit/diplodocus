use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("No se encontró FFmpeg instalado en el sistema.")]
    FfmpegNotFound,

    #[error("Ya hay una exportación en curso.")]
    ExportAlreadyRunning,

    #[error("{0}")]
    InvalidInput(String),

    #[error("Error de archivo o sistema: {0}")]
    Io(#[from] std::io::Error),

    #[error("{0}")]
    Render(String),

    #[error("{0}")]
    Encoding(String),

    #[error("Error interno de sincronización en el estado de exportación.")]
    StatePoisoned,
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
