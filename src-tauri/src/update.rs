use tauri_plugin_updater::UpdaterExt;
#[derive(serde::Serialize)]
pub struct Available {
    version: String,
    body: Option<String>,
}
#[tauri::command]
pub async fn check_signed_update(app: tauri::AppHandle) -> Result<Option<Available>, String> {
    let update = app
        .updater()
        .map_err(|_| "Updater unavailable.")?
        .check()
        .await
        .map_err(|_| "Could not check signed Ellify updates.")?;
    Ok(update.map(|u| Available {
        version: u.version,
        body: u.body,
    }))
}
#[tauri::command]
pub async fn install_signed_update(app: tauri::AppHandle, version: String) -> Result<(), String> {
    let update = app
        .updater()
        .map_err(|_| "Updater unavailable.")?
        .check()
        .await
        .map_err(|_| "Could not check signed Ellify updates.")?
        .ok_or("No newer update available.")?;
    if update.version != version {
        return Err("The available version changed. Check again before installing.".into());
    }
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|_| "The signed update could not be verified or installed.".into())
}
