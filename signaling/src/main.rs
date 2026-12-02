use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, State,
    },
    response::Response,
    routing::get,
    Router,
};
use tokio::{net::TcpListener, sync::broadcast};
use std::{collections::HashMap, sync::Arc};
use tokio::sync::Mutex;
use tower_http::services::ServeDir;

type RoomSender = broadcast::Sender<String>;
type Rooms = Arc<Mutex<HashMap<String, RoomSender>>>;

#[tokio::main]
async fn main() -> std::io::Result<()> {
    let rooms: Rooms = Arc::new(Mutex::new(HashMap::new()));
    let frontend_dir = std::env::var("FRONTEND_DIR").unwrap_or_else(|_| "../frontend".to_string());
    let app = Router::new()
        .route("/ws/{room_id}", get(connect))
        .fallback_service(ServeDir::new(frontend_dir))
        .with_state(rooms);

    let listener = TcpListener::bind("0.0.0.0:3000").await?;
    println!("Listening on http://localhost:3000");
    axum::serve(listener, app).await
}

async fn connect(
    ws: WebSocketUpgrade,
    Path(room_id): Path<String>,
    State(rooms): State<Rooms>,
) -> Response {
    let messages = {
        let mut rooms = rooms.lock().await;

        rooms
            .entry(room_id)
            .or_insert_with(|| broadcast::channel::<String>(32).0)
            .clone()
    };

    ws.on_upgrade(move |socket| relay(socket, messages))
}

async fn relay(mut socket: WebSocket, messages: broadcast::Sender<String>) {
    let mut incoming = messages.subscribe();

    loop {
        tokio::select! {
            frame = socket.recv() => {
                match frame {
                    Some(Ok(Message::Text(text))) => {
                        let _ = messages.send(text.to_string());
                    }
                    Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                    _ => {}
                }
            }
            message = incoming.recv() => {
                match message {
                    Ok(text) => {
                        if socket.send(Message::Text(text.into())).await.is_err() {
                            break;
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => continue,
                    Err(broadcast::error::RecvError::Closed) => break,
                }
            }
        }
    }
}