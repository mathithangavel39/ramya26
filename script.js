const firebaseConfig = window.firebaseConfig || {};
let db = null;
let firebaseAuth = null;

if (
  typeof firebase !== "undefined" &&
  firebaseConfig.apiKey &&
  firebaseConfig.apiKey !== "YOUR_API_KEY" &&
  firebaseConfig.projectId &&
  firebaseConfig.projectId !== "YOUR_PROJECT_ID"
) {
  try {
    firebase.initializeApp(firebaseConfig);
    db = firebase.firestore();
    firebaseAuth = firebase.auth();
  } catch (error) {
    console.error("Firebase initialization failed:", error);
  }
}

let currentVisitor = "Anonymous";
let isPlaying = false;
let trackingEnabled = false;
let trackingSessionPromise = null;
let trackingSessionOpenPromise = null;
let trackingSessionOpenFailed = false;
const completedVideoNumbers = new Set();

const song = document.getElementById("bgSong");
const birthdayCountdown = document.getElementById("birthdayCountdown");
const birthdayTarget = new Date("2026-12-26T00:00:00+05:30").getTime();
let birthdayCountdownInterval;

function updateBirthdayCountdown() {
  const remaining = birthdayTarget - Date.now();

  if (remaining <= 0) {
    birthdayCountdown.textContent = "It's birthday time! 🎂";
    clearInterval(birthdayCountdownInterval);
    return;
  }

  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  const twoDigits = (value) => String(value).padStart(2, "0");

  birthdayCountdown.textContent =
    `${days}d ${twoDigits(hours)}h ${twoDigits(minutes)}m ${twoDigits(seconds)}s`;
}

birthdayCountdownInterval = setInterval(updateBirthdayCountdown, 1000);
updateBirthdayCountdown();

const playBtn = document.getElementById("playBtn");
const playStatus = document.getElementById("playStatus");
const lyricLines = document.querySelectorAll(".lyric-line");
const lyricsBox = document.getElementById("lyricsBox");
let activeLyricIndex = -1;
const eraVideos = document.querySelectorAll(".era-video");

function setTrackingStatus(message) {
  document.querySelectorAll(".tracking-status").forEach((status) => {
    status.textContent = message;
  });
}

function getTrackingErrorMessage(error, fallback) {
  const code = error && error.code;

  if (
    code === "auth/configuration-not-found" ||
    code === "auth/operation-not-allowed"
  ) {
    return "Firebase Anonymous sign-in is not enabled; this visit was not saved.";
  }

  if (code === "permission-denied") {
    return "Firebase denied the tracking write; confirm the Firestore rules are published.";
  }

  if (code === "failed-precondition") {
    return "Firebase Firestore is not ready; confirm the database is set up.";
  }

  return fallback;
}

async function createTrackingSession(visitorName) {
  if (!db || !firebaseAuth) {
    throw new Error("Firebase Web configuration is missing or invalid.");
  }

  const credential = firebaseAuth.currentUser
    ? { user: firebaseAuth.currentUser }
    : await firebaseAuth.signInAnonymously();
  const sessionRef = db.collection("gift_sessions").doc();

  await sessionRef.set({
    ownerUid: credential.user.uid,
    name: visitorName,
    dobVerified: false,
    giftOpened: false,
    consentGiven: true,
    submittedAt: firebase.firestore.FieldValue.serverTimestamp(),
    openedAt: null,
    lastActivityAt: firebase.firestore.FieldValue.serverTimestamp(),
    songPlayed: false,
    songPlayCount: 0,
    lastSongPlayedAt: null,
    videoPlayCount: 0,
    videosPlayed: [],
    videosCompleted: [],
    lastVideoPlayedAt: null,
    lastVideoCompletedAt: null,
    watchedAllVideos: false,
    videoCount: eraVideos.length
  });

  return sessionRef;
}

async function recordTrackingEvent(eventType, details) {
  if (!trackingEnabled || !db || !trackingSessionOpenPromise) {
    return;
  }

  try {
    const sessionRef = await trackingSessionOpenPromise;
    if (!sessionRef) {
      return;
    }

    const fieldValue = firebase.firestore.FieldValue;
    const event = {
      eventType,
      recordedAt: fieldValue.serverTimestamp()
    };
    const update = {
      lastActivityAt: fieldValue.serverTimestamp()
    };

    if (eventType === "song_played") {
      update.songPlayed = true;
      update.songPlayCount = fieldValue.increment(1);
      update.lastSongPlayedAt = fieldValue.serverTimestamp();
    } else if (eventType === "video_started") {
      event.videoNumber = details.videoNumber;
      event.caption = details.caption;
      update.videosPlayed = fieldValue.arrayUnion(details.videoNumber);
      update.videoPlayCount = fieldValue.increment(1);
      update.lastVideoPlayedAt = fieldValue.serverTimestamp();
    } else if (eventType === "video_completed") {
      event.videoNumber = details.videoNumber;
      event.caption = details.caption;
      update.videosCompleted = fieldValue.arrayUnion(details.videoNumber);
      update.lastVideoCompletedAt = fieldValue.serverTimestamp();
      if (details.watchedAllVideos) {
        update.watchedAllVideos = true;
      }
    }

    const batch = db.batch();
    batch.set(sessionRef.collection("events").doc(), event);
    batch.update(sessionRef, update);
    await batch.commit();
  } catch (error) {
    console.error("Firebase activity tracking failed:", error);
    setTrackingStatus(
      getTrackingErrorMessage(
        error,
        "Activity tracking failed; some details may not have been saved."
      )
    );
  }
}

song.addEventListener("play", () => {
  eraVideos.forEach((video) => {
    if (!video.paused) {
      video.pause();
    }
  });
  void recordTrackingEvent("song_played");
});

song.addEventListener("pause", () => {
  if (song.ended) {
    return;
  }

  isPlaying = false;
  playBtn.innerText = "▶️";
  playBtn.classList.remove("pulse");
  playStatus.innerText = "Paused 🎵";
});

eraVideos.forEach((video, index) => {
  const videoNumber = index + 1;
  const caption = video.nextElementSibling.textContent.trim();

  video.addEventListener("play", () => {
    eraVideos.forEach((otherVideo) => {
      if (otherVideo !== video && !otherVideo.paused) {
        otherVideo.pause();
      }
    });

    if (!song.paused) {
      song.pause();
    }

    void recordTrackingEvent("video_started", { videoNumber, caption });
  });

  video.addEventListener("ended", () => {
    completedVideoNumbers.add(videoNumber);
    void recordTrackingEvent("video_completed", {
      videoNumber,
      caption,
      watchedAllVideos: completedVideoNumbers.size === eraVideos.length
    });
  });
});

const supportsAacAudio = Boolean(
  document.createElement("audio").canPlayType('audio/mp4; codecs="mp4a.40.2"')
);

if (!supportsAacAudio) {
  eraVideos.forEach((video) => {
    const audio = new Audio(video.dataset.audioSrc);
    audio.preload = "none";
    let audioLoadStarted = false;
    video.muted = true;

    video.addEventListener("play", () => {
      if (!audioLoadStarted) {
        audio.preload = "auto";
        audio.load();
        audioLoadStarted = true;
      }
    });

    video.addEventListener("playing", () => {
      audio.currentTime = video.currentTime;
      audio.playbackRate = video.playbackRate;
      audio.play().catch((err) => {
        if (err.name === "AbortError" && video.paused) {
          return;
        }
        console.error("Video audio playback failed:", err);
      });
    });

    video.addEventListener("pause", () => audio.pause());
    video.addEventListener("seeked", () => {
      audio.currentTime = video.currentTime;
    });
    video.addEventListener("ratechange", () => {
      audio.playbackRate = video.playbackRate;
    });
    video.addEventListener("timeupdate", () => {
      if (!audio.paused && Math.abs(audio.currentTime - video.currentTime) > 0.3) {
        audio.currentTime = video.currentTime;
      }
    });
    video.addEventListener("ended", () => {
      audio.pause();
      audio.currentTime = 0;
    });
  });
}

const backgroundImages = [
  "collage-background.png",
  "birthday-collage.png",
  "hands-collage.png"
];
let currentBackgroundIndex = 0;

function changeBackgroundImage() {
  document.body.style.setProperty(
    "--page-background-image",
    `url("${backgroundImages[currentBackgroundIndex]}")`
  );
  currentBackgroundIndex = (currentBackgroundIndex + 1) % backgroundImages.length;
}

// Floating Hearts Generator
function createHeart() {
  const container = document.getElementById("heartsContainer");
  const heart = document.createElement("div");
  heart.classList.add("heart");
  const emojis = ["💖", "✨", "🎂", "💝", "🌸", "💫"];
  heart.innerText = emojis[Math.floor(Math.random() * emojis.length)];
  heart.style.left = Math.random() * 100 + "vw";
  heart.style.animationDuration = (Math.random() * 3 + 4) + "s";
  heart.style.fontSize = (Math.random() * 14 + 14) + "px";
  container.appendChild(heart);

  setTimeout(() => {
    heart.remove();
  }, 7000);
}
setInterval(createHeart, 600);

// Unlock Gift & Log Scan in Firebase
async function unlockGift() {
  const dobInput = document.getElementById("visitorDob");
  const dobError = document.getElementById("dobError");
  const nameInput = document.getElementById("visitorName").value.trim();

  if (dobInput.value !== "2005-12-26") {
    dobError.textContent = "Enter the correct date of birth to unlock this gift.";
    dobError.classList.add("visible");
    dobInput.setAttribute("aria-invalid", "true");
    return;
  }

  dobError.textContent = "";
  dobError.classList.remove("visible");
  dobInput.removeAttribute("aria-invalid");

  const isMathi = nameInput.toLocaleLowerCase() === "mathi";
  if (!isMathi && Date.now() < birthdayTarget) {
    const message = "This gift will open when the countdown ends.";
    dobError.textContent = message;
    dobError.classList.add("visible");
    window.alert(message);
    return;
  }

  currentVisitor = nameInput;
  trackingEnabled = document.getElementById("trackingConsent").checked;

  if (trackingEnabled && !trackingSessionPromise) {
    trackingSessionOpenPromise = null;
    trackingSessionOpenFailed = false;
    setTrackingStatus("Saving your consented visit to Firebase...");
    trackingSessionPromise = createTrackingSession(currentVisitor)
      .then((sessionRef) => {
        setTrackingStatus("Consent recorded; the gift is not opened yet.");
        return sessionRef;
      })
      .catch((error) => {
        console.error("Firebase visit could not be saved:", error);
        trackingSessionPromise = null;
        trackingSessionOpenPromise = null;
        setTrackingStatus(
          getTrackingErrorMessage(
            error,
            "Firebase tracking is unavailable; this visit may not be saved."
          )
        );
        return null;
      });
  } else if (!trackingEnabled) {
    setTrackingStatus(
      trackingSessionPromise
        ? "Further activity is not being recorded; the consented form submission may remain saved."
        : "This visit is not being recorded."
    );
  }

  completedVideoNumbers.clear();

  if (trackingEnabled && trackingSessionPromise) {
    if (trackingSessionOpenFailed) {
      trackingSessionOpenPromise = null;
      trackingSessionOpenFailed = false;
    }

    if (!trackingSessionOpenPromise) {
      trackingSessionOpenPromise = trackingSessionPromise
        .then(async (sessionRef) => {
          if (!sessionRef) {
            return null;
          }

          await sessionRef.update({
            dobVerified: true,
            giftOpened: true,
            openedAt: firebase.firestore.FieldValue.serverTimestamp(),
            lastActivityAt: firebase.firestore.FieldValue.serverTimestamp()
          });
          setTrackingStatus("Gift opening time saved to Firebase.");
          return sessionRef;
        })
      .catch((error) => {
        console.error("Firebase gift opening could not be saved:", error);
        trackingSessionOpenFailed = true;
        setTrackingStatus(
          getTrackingErrorMessage(
            error,
            "Gift opening could not be saved; activity may not be saved."
          )
        );
        return null;
      });
    }
  }

  document.body.classList.add("gift-unlocked");
  changeBackgroundImage();
  setInterval(changeBackgroundImage, 6000);

  document.getElementById("entryScreen").classList.add("hidden");
  document.getElementById("giftScreen").classList.remove("hidden");

  for (let i = 0; i < 12; i++) {
    setTimeout(createHeart, i * 100);
  }
}

// Play / Pause Song
async function toggleSong() {
  if (!isPlaying) {
    try {
      await song.play();
      isPlaying = true;
      playBtn.innerText = "⏸️";
      playBtn.classList.add("pulse");
      playStatus.innerText = "Playing for you... 💖";
    } catch (err) {
      console.error("Audio play failed:", err);
      playStatus.innerText = "Check MP3 file name in folder ⚠️";
    }
  } else {
    song.pause();
    isPlaying = false;
    playBtn.innerText = "▶️";
    playBtn.classList.remove("pulse");
    playStatus.innerText = "Paused 🎵";
  }
}

// Live-synced lyrics highlight and auto-scroll
function syncLyrics() {
  let activeIndex = -1;

  lyricLines.forEach((line, idx) => {
    const lineTime = Number(line.dataset.time);
    if (Number.isFinite(lineTime) && song.currentTime >= lineTime) {
      activeIndex = idx;
    }
  });

  if (activeIndex === activeLyricIndex) {
    return;
  }

  activeLyricIndex = activeIndex;
  lyricLines.forEach((line, idx) => {
    line.classList.toggle("active", idx === activeIndex);
  });

  if (activeIndex !== -1 && lyricsBox) {
    const activeLine = lyricLines[activeIndex];
    const lineTop =
      activeLine.getBoundingClientRect().top -
      lyricsBox.getBoundingClientRect().top +
      lyricsBox.scrollTop -
      lyricsBox.clientTop;
    const targetScrollTop =
      lineTop -
      lyricsBox.clientHeight / 2 +
      activeLine.clientHeight / 2;

    lyricsBox.scrollTo({
      top: Math.max(0, targetScrollTop),
      behavior: "smooth"
    });
  }
}

song.addEventListener("timeupdate", syncLyrics);

song.onended = () => {
  isPlaying = false;
  playBtn.innerText = "▶️";
  playBtn.classList.remove("pulse");
  playStatus.innerText = "Tap to play again 🔁";
  lyricLines.forEach((line) => line.classList.remove("active"));
  activeLyricIndex = -1;
};