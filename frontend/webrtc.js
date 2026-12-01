let peerConnection = null;
let pendingIceCandidates = [];

function createPeerConnection(localStream) {
    peerConnection = new RTCPeerConnection({
        iceServers: [
            { urls: "stun:stun.l.google.com:19302" }
        ]
    });

    // Add camera and microphone tracks
    localStream.getTracks().forEach(track => {
        peerConnection.addTrack(track, localStream);
    });

    // Display remote video when received
    peerConnection.ontrack = (event) => {
        const remoteVideo = document.getElementById("remoteVideo");
        const placeholder = document.getElementById("remotePlaceholder");
        remoteVideo.onplaying = () => {
            placeholder.style.display = "none";
        };
        remoteVideo.srcObject = event.streams[0];
    };

    peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
            console.log("ICE candidate:", event.candidate);
        }
    };

    console.log("WebRTC peer connection created");

    return peerConnection;
}


async function generateOffer() {
    if (!peerConnection) {
        console.log("Create a peer connection first");
        return;
    }

    try {
        // Generate an SDP offer
        const offer = await peerConnection.createOffer();

        // Save the offer as our local description
        await peerConnection.setLocalDescription(offer);

        console.log("WebRTC offer created successfully");
        console.log("Offer:", peerConnection.localDescription);
        console.log("Signaling state:", peerConnection.signalingState);

        return peerConnection.localDescription;

    } catch (error) {
        console.error("Error creating offer:", error);
    }
}


async function generateAnswer(remoteOffer) {
    if (!peerConnection) {
        throw new Error("Create a peer connection first");
    }

    // Receive and save the other browser's offer
    await peerConnection.setRemoteDescription(remoteOffer);
    await flushPendingIce(); // Flush any queued ICE candidates

    // Create our response
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);

    console.log("WebRTC answer created successfully");
    console.log("Answer:", peerConnection.localDescription);

    return peerConnection.localDescription;
}

async function receiveAnswer(remoteAnswer) {
    if (!peerConnection) {
        throw new Error("Create a peer connection first");
    }

    // Save the answer received from the other browser
    await peerConnection.setRemoteDescription(remoteAnswer);
    await flushPendingIce(); // Flush any queued ICE candidates

    console.log("Remote answer received successfully");
    console.log("Signaling state:", peerConnection.signalingState);
}

async function receiveIceCandidate(candidate) {
    if (!peerConnection) {
        throw new Error("Peer connection not initialized");
    }

    if (!candidate) return;

    // Store candidates until the remote description is ready
    if (!peerConnection.remoteDescription) {
        pendingIceCandidates.push(candidate);
        console.log("ICE candidate queued");
        return;
    }

    // Add the candidate to the WebRTC connection
    await peerConnection.addIceCandidate(candidate);
    console.log("Remote ICE candidate added");
}

async function flushPendingIce() {
    while (pendingIceCandidates.length > 0) {
        const candidate = pendingIceCandidates.shift();
        await peerConnection.addIceCandidate(candidate);
    }
}

function closePeerConnection() {
    if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
    }

    document.getElementById("remoteVideo").srcObject = null;
    document.getElementById("remotePlaceholder").style.display = "flex";
    pendingIceCandidates = [];
}