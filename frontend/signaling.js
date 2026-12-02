
let socket = null;
let remotePeerId = null;
let offerSent = false;
let pingTimer = null;

const clientId = crypto.randomUUID();

function sendSignal(type, data = {}) {
    if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({
            type: type,
            from: clientId,
            to: remotePeerId,
            ...data
        }));
    }
}

// Prepare WebRTC and send ICE candidates through WebSocket
function preparePeerConnection() {
    if (peerConnection) return;

    createPeerConnection(localStream);
    peerConnection.onicecandidate = (event) => {
        if (event.candidate && remotePeerId) {
            sendSignal("ice", {
                candidate: event.candidate.toJSON()
            });
        }
    };

    peerConnection.onconnectionstatechange = () => {
        if (!peerConnection) return;

    const state = peerConnection.connectionState;
    const status = document.getElementById("status");

    if (state === "connected") {
        status.textContent = "Status: WebRTC connected";
    }
    else if (state === "disconnected") {
        status.textContent = "Status: Connection interrupted";
    }
    else if (state === "failed") {
        closePeerConnection();
        remotePeerId = null;
        offerSent = false;

        status.textContent = "Status: Waiting for others...";
        sendSignal("join");
    }
    };
}

// Connect to the Rust server
function startServerCall() {
    const status = document.getElementById("status");
    const roomId = document.getElementById("roomId").value.trim();

    if (!roomId) {
        status.textContent = "Status: Enter a Room ID";
        return;
    }

    if (!localStream) {
        status.textContent = "Status: Turn on camera first";
        return;
    }

    if (socket) return;

    preparePeerConnection();

    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const serverUrl = `${proto}//${location.host}`;
    
    socket = new WebSocket(
        serverUrl + "/ws/" + encodeURIComponent(roomId)
    );

    const currentSocket = socket;

    socket.onopen = () => {
        sendSignal("join");
        status.textContent = "Status: Waiting for others...";
        pingTimer = setInterval(() => {
            if (currentSocket.readyState === WebSocket.OPEN) {
                currentSocket.send(JSON.stringify({ type: "ping", from: clientId }));
            }
        }, 25000);
    };

    socket.onmessage = async (event) => {
        try {
            const message = JSON.parse(event.data);
            await handleSignal(message);
        } catch (error) {
            console.error("Signaling error:", error);
            status.textContent = "Status: " + error.message;
        }
    };

    socket.onerror = () => {
        status.textContent = "Status: Signaling server error";
    };

    clearInterval(pingTimer);

    socket.onclose = () => {
        if (socket !== currentSocket) return;

        socket = null;
        remotePeerId = null;
        offerSent = false;
        closePeerConnection();

        status.textContent = "Status: Server disconnected";
    };
}

// Handle messages relayed by Rust
async function handleSignal(message) {
    if (message.from === clientId) return;
    if (message.to && message.to !== clientId) return;
    if (message.type === "ping") return;

if (remotePeerId && message.from !== remotePeerId) {
        // A join from a new client id means the old peer reloaded or left;
        if (message.type === "join") {
            closePeerConnection();
            remotePeerId = null;
            offerSent = false;
        } else {
            return;
        }
    }

    if (message.type === "join" || message.type === "present") {
        remotePeerId = message.from;
        preparePeerConnection();

        if (message.type === "join") {
            sendSignal("present", { to: remotePeerId });
        }

        // Only one participant creates the offer
        if (clientId > remotePeerId && !offerSent) {
            offerSent = true;

            const offer = await generateOffer();

            sendSignal("offer", {
                description: {
                    type: offer.type,
                    sdp: offer.sdp
                }
            });
        }
    }

    else if (message.type === "offer") {
        remotePeerId = message.from;
        preparePeerConnection();

        const answer = await generateAnswer(
            message.description
        );

        sendSignal("answer", {
            description: {
                type: answer.type,
                sdp: answer.sdp
            }
        });
    }

    else if (message.type === "answer") {
        await receiveAnswer(message.description);
    }

    else if (message.type === "ice") {
        await receiveIceCandidate(message.candidate);
    }

    else if (message.type === "leave") {
        if (!remotePeerId || message.from !== remotePeerId) {
        return;
    }
    closePeerConnection();
    remotePeerId = null;
    offerSent = false;

    document.getElementById("status").textContent = "Status: Waiting for others...";
    // Announce availability to participants who joined recently
    sendSignal("join");
    }
}

// Leave the room and close the WebSocket
function stopServerCall() {
    sendSignal("leave");

    if (socket) {
        const oldSocket = socket;
        socket = null;
        oldSocket.close();
    }

    remotePeerId = null;
    offerSent = false;
}

// Tell the other peer right away when this tab is closed or refreshed
window.addEventListener("pagehide", () => sendSignal("leave"));