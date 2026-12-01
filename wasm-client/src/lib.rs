
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use web_sys::{HtmlVideoElement, MediaStreamTrack};

#[wasm_bindgen]
pub fn stop_camera() -> Result<(), JsValue> {
    // Find the webpage
    let window = web_sys::window().unwrap();
    let document = window.document().unwrap();

    // Find our video element
    let video = document
        .get_element_by_id("localVideo")
        .unwrap()
        .dyn_into::<HtmlVideoElement>()?;

    // Stop the camera if it is running
    if let Some(stream) = video.src_object() {
        for track in stream.get_tracks().iter() {
            let track: MediaStreamTrack = track.dyn_into()?;
            track.stop();
        }
    }

    // Remove the video stream
    video.set_src_object(None);

    Ok(())
}


#[wasm_bindgen]
pub fn toggle_mute() -> Result<bool, JsValue> {
    let window = web_sys::window().unwrap();
    let document = window.document().unwrap();

    // Find the local video element
    let video = document
        .get_element_by_id("localVideo")
        .unwrap()
        .dyn_into::<HtmlVideoElement>()?;

    // Get the current media stream
    let stream = video.src_object()
        .ok_or_else(|| JsValue::from_str("No active media stream"))?;

    // Find the microphone track
    let audio_tracks = stream.get_audio_tracks();

    if audio_tracks.length() == 0 {
        return Err(JsValue::from_str("No microphone found"));
    }

    let track: MediaStreamTrack =
        audio_tracks.get(0).dyn_into()?;

    // Toggle microphone state
    let enabled = !track.enabled();
    track.set_enabled(enabled);

    // Return the new state
    Ok(enabled)
}


#[wasm_bindgen]
pub fn toggle_camera() -> Result<bool, JsValue> {
    let window = web_sys::window()
        .ok_or_else(|| JsValue::from_str("Window not found"))?;

    let document = window.document()
        .ok_or_else(|| JsValue::from_str("Document not found"))?;

    // Find the local video element
    let video = document
        .get_element_by_id("localVideo")
        .ok_or_else(|| JsValue::from_str("Local video not found"))?
        .dyn_into::<HtmlVideoElement>()?;

    // Get the media stream
    let stream = video.src_object()
        .ok_or_else(|| JsValue::from_str("No active media stream"))?;

    // Find the camera track
    let video_tracks = stream.get_video_tracks();

    if video_tracks.length() == 0 {
        return Err(JsValue::from_str("No camera track found"));
    }

    let track: MediaStreamTrack =
        video_tracks.get(0).dyn_into()?;

    // Toggle camera state
    let enabled = !track.enabled();
    track.set_enabled(enabled);

    Ok(enabled)
}

