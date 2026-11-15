use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State,
    },
    response::{Html, Response},
    routing::get,
    Router,
};
use tokio::{net::TcpListener, sync::broadcast};

#[tokio::main]
async fn main() -> std::io::Result<()> {
    let (messages, _) = broadcast::channel::<String>(32);

    let app = Router::new()
        .route("/", get(|| async { Html("<h1>Signaling server is running</h1>") }))
        .route("/ws", get(connect))
        .with_state(messages);

    let listener = TcpListener::bind("127.0.0.1:3000").await?;
    println!("Listening on http://localhost:3000");
    axum::serve(listener, app).await
}

async fn connect(
    ws: WebSocketUpgrade,
    State(messages): State<broadcast::Sender<String>>,
) -> Response {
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