
let testChannel = null;
let testPartner = null;
let offerSent = false;

const myTestId = crypto.randomUUID();

// Send a signaling message to another browser tab
function sendTestMessage(type, data = {}) {
    if (!testChannel) return;

    testChannel.postMessage({
        type: type,
        from: myTestId,
        to: testPartner,
        ...data
    });
}

// Decide which browser creates the offer
async function createTestOffer() {
    if (!testPartner || offerSent) return;
    if (myTestId < testPartner) return;

    offerSent = true;

    const offer = await generateOffer();

    if (!offer) {
        throw new Error("Could not create offer");
    }

    sendTestMessage("offer", {
        description: {
            type: offer.type,
            sdp: offer.sdp
        }
    });
}

// Start the local two-tab test
async function startLocalTest() {
    const status = document.getElementById("status");
    const room = document.getElementById("roomId").value.trim();

    if (!room) {
        status.textContent = "Status: Enter a Room ID";
        return;
    }

    if (!localStream) {
        status.textContent = "Status: Turn on camera first";
        return;
    }

    if (testChannel) return;

    try {
        if (!peerConnection) {
            createPeerConnection(localStream);
        }

        if (peerConnection.signalingState !== "stable") {
            status.textContent = "Status: End the previous test first";
            return;
        }

        testChannel = new BroadcastChannel(
            "rust-video-test-" + room
        );

        // Receive messages from the other browser
        testChannel.onmessage = async (event) => {
            const message = event.data;

            if (message.from === myTestId) return;
            if (message.to && message.to !== myTestId) return;

            if (testPartner && message.from !== testPartner) {
                return;
            }

            try {
                if (message.type === "ready") {
                    testPartner = message.from;

                    sendTestMessage("present");
                    await createTestOffer();
                }

                else if (message.type === "present") {
                    testPartner = message.from;
                    await createTestOffer();
                }

                else if (message.type === "offer") {
                    testPartner = message.from;

                    const answer = await generateAnswer(
                        message.description
                    );

                    sendTestMessage("answer", {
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
                    stopLocalTest(false);
                    closePeerConnection();

                    status.textContent =
                        "Status: Other participant left";
                }
            } catch (error) {
                console.error("Signaling error:", error);
                status.textContent =
                    "Status: " + error.message;
            }
        };

        // Send discovered ICE candidates to the other tab
        peerConnection.onicecandidate = (event) => {
            if (event.candidate && testPartner) {
                sendTestMessage("ice", {
                    candidate: event.candidate.toJSON()
                });
            }
        };

        // Display connection status
        peerConnection.onconnectionstatechange = () => {
            if (peerConnection) {
                status.textContent =
                    "Status: WebRTC " + peerConnection.connectionState;
            }
        };

        sendTestMessage("ready");

        status.textContent =
            "Status: Waiting for another participant";

    } catch (error) {
        console.error(error);
        status.textContent = "Status: " + error.message;
    }
}

// Close the temporary signaling channel
function stopLocalTest(notify = true) {
    if (notify) {
        sendTestMessage("leave");
    }

    if (testChannel) {
        testChannel.close();
        testChannel = null;
    }

    testPartner = null;
    offerSent = false;
}
