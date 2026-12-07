import './share.css';
import { createModalDismissButton } from '../../shared/modalDismiss.js';
import {
	googlePhotosAuthMessageFromPayload,
	googlePhotosReconnectUrl,
	googlePhotosRowStateFromStatus,
	isGooglePhotosReconnectPayload
} from "../../shared/googlePhotosClient.js";
import {
	xIcon,
	facebookIcon,
	redditIcon,
	linkedinIcon,
	smsIcon,
	emailIcon,
	shareIcon,
	linkIcon,
	qrCodeIcon,
	pictureIcon,
	googlePhotosIcon,
} from '../../icons/svg-strings.js';

const html = String.raw;

async function copyTextToClipboard(text) {
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch {
		// ignore
	}
	try {
		const ta = document.createElement("textarea");
		ta.value = text;
		ta.style.position = "fixed";
		ta.style.left = "-9999px";
		document.body.appendChild(ta);
		ta.focus();
		ta.select();
		const ok = document.execCommand("copy");
		document.body.removeChild(ta);
		return ok;
	} catch {
		return false;
	}
}

function openShareUrl(url) {
	try {
		window.open(url, "_blank", "noopener,noreferrer");
	} catch {
		window.location.href = url;
	}
}

function openPreparedVideo(url) {
	try {
		const tab = window.open(url, "_blank");
		if (tab) {
			try { tab.opener = null; } catch { /* the video is already open */ }
			return;
		}
	} catch { /* open in the current tab */ }
	window.location.href = url;
}

function downloadShareUrl(url) {
	const link = document.createElement("a");
	link.href = url;
	link.download = "";
	document.body.appendChild(link);
	link.click();
	link.remove();
}

function buildSmsHref(body) {
	const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent || "");
	const sep = isIOS ? "&" : "?";
	return `sms:${sep}body=${encodeURIComponent(body)}`;
}

function canShareImageFiles() {
	if (typeof navigator.share !== "function") return false;
	if (typeof navigator.canShare !== "function") return true;
	try {
		const probe = new File([new Uint8Array(0)], "probe.jpg", { type: "image/jpeg" });
		return navigator.canShare({ files: [probe] });
	} catch {
		return false;
	}
}

function extensionForImageContentType(contentType) {
	const t = String(contentType || "").toLowerCase();
	if (t === "image/jpeg") return ".jpg";
	if (t === "image/webp") return ".webp";
	if (t === "image/gif") return ".gif";
	return ".png";
}

function parseFilenameFromContentDisposition(header) {
	if (!header || typeof header !== "string") return null;
	const m = /filename\*=UTF-8''([^;]+)|filename="([^"]+)"|filename=([^;\s]+)/i.exec(header);
	const raw = m?.[1] || m?.[2] || m?.[3];
	if (!raw) return null;
	try {
		return decodeURIComponent(raw.trim());
	} catch {
		return raw.trim();
	}
}

function isShareAbortError(err) {
	return err && typeof err === "object" && "name" in err && err.name === "AbortError";
}

class AppModalShare extends HTMLElement {
	constructor() {
		super();
		this._isOpen = false;
		this._qrModalOpen = false;
		this._creationId = null;
		this._shareUrl = null;
		this._loading = false;
		this._openRequestId = 0;
		this._ctaTimers = new Set();
		this._vynlyStatusRequestId = 0;
		this._vynlyShareEligible = true;
		this._vynlyVideo = false;
		this._videoFlowId = 0;
		this._videoPosting = false;
		this._preparedVideoUrl = null;
		this._vynlyPostedUrl = null;
		this._vynlyPosted = false;
		this._googlePhotosStatusRequestId = 0;
		this._googlePhotosConfigured = false;
		this._googlePhotosRowState = "hidden";
		this._googlePhotosAuthMessage = "";
		this._imageExportEligible = false;
		this._isGroupCreation = false;
		this._vynlyGroupImages = false;

		this.handleOpen = this.handleOpen.bind(this);
		this.handleCloseAllModals = this.handleCloseAllModals.bind(this);
		this.closeQrModal = this.closeQrModal.bind(this);
		this.handleDialogClose = this.handleDialogClose.bind(this);
		this.handleQrDialogClose = this.handleQrDialogClose.bind(this);
	}

	connectedCallback() {
		this.setAttribute('data-modal', '');
		this.render();
		this.setupEventListeners();
		this.updateButtons();
	}

	disconnectedCallback() {
		document.removeEventListener("open-share-modal", this.handleOpen);
		document.removeEventListener("close-all-modals", this.handleCloseAllModals);
		this.dialog?.removeEventListener("close", this.handleDialogClose);
		this.qrDialog?.removeEventListener("close", this.handleQrDialogClose);
		this.closeVideoDialog();

		for (const t of this._ctaTimers) clearTimeout(t);
		this._ctaTimers.clear();
	}

	/** @returns {HTMLDialogElement | null} */
	get dialog() {
		const el = this.querySelector("dialog[data-overlay]");
		return el?.tagName === "DIALOG" ? /** @type {HTMLDialogElement} */ (el) : null;
	}

	/** @returns {HTMLDialogElement | null} */
	get qrDialog() {
		const el = this.querySelector("dialog[data-qr-overlay]");
		return el?.tagName === "DIALOG" ? /** @type {HTMLDialogElement} */ (el) : null;
	}

	get videoDialog() {
		const el = this.querySelector("dialog[data-video-overlay]");
		return el?.tagName === "DIALOG" ? /** @type {HTMLDialogElement} */ (el) : null;
	}

	render() {
		/* Tile chrome classes stay on the wrapping <span>; do not put them on the SVG
		   (20×20 + border-radius 10px becomes a circle around the glyph). */
		const iconX = xIcon();
		const iconFacebook = facebookIcon();
		const iconReddit = redditIcon();
		const iconLinkedin = linkedinIcon();
		const iconSms = smsIcon();
		const iconEmail = emailIcon();
		const iconShare = shareIcon();
		const iconQrCode = qrCodeIcon();
		const iconLink = linkIcon();
		const iconPicture = pictureIcon();
		const iconGooglePhotos = googlePhotosIcon();

		this.innerHTML = html`
			<dialog class="app-dialog share-dialog" data-overlay aria-labelledby="share-modal-title">
				<header class="app-dialog__header">
					<h2 id="share-modal-title" class="app-dialog__title">Share</h2>
				</header>
				<div class="app-dialog__body share-modal-body">
						<!--
												<p class="share-modal-note">
													<span class="share-modal-note-strong">You may be rewarded if someone joins after viewing.</span>
												</p>
												-->
			
						<div class="share-action-list" role="list">
							<button type="button" class="share-action-row" data-share-x>
								<span class="share-action-left">
									<span class="share-option-icon share-option-icon-x is-brand">${iconX}</span>
									<span class="share-action-text">
										<span class="share-action-title">Share on X</span>
										<span class="share-action-subtitle">Formerly known as Twitter</span>
									</span>
								</span>
								<span class="share-action-cta share-action-cta-x" data-cta><span
										class="share-action-cta-label">Post</span></span>
							</button>
			
							<button type="button" class="share-action-row" data-share-facebook>
								<span class="share-action-left">
									<span class="share-option-icon share-option-icon-facebook is-brand">${iconFacebook}</span>
									<span class="share-action-text">
										<span class="share-action-title">Share on Facebook</span>
										<span class="share-action-subtitle">Show your friends</span>
									</span>
								</span>
								<span class="share-action-cta share-action-cta-facebook" data-cta><span
										class="share-action-cta-label">Share</span></span>
							</button>
			
							<button type="button" class="share-action-row" data-share-reddit>
								<span class="share-action-left">
									<span class="share-option-icon share-option-icon-reddit is-brand">${iconReddit}</span>
									<span class="share-action-text">
										<span class="share-action-title">Post to Reddit</span>
										<span class="share-action-subtitle">Share to a subreddit</span>
									</span>
								</span>
								<span class="share-action-cta share-action-cta-reddit" data-cta><span
										class="share-action-cta-label">Post</span></span>
							</button>
			
							<button type="button" class="share-action-row" data-share-linkedin>
								<span class="share-action-left">
									<span class="share-option-icon share-option-icon-linkedin is-brand">${iconLinkedin}</span>
									<span class="share-action-text">
										<span class="share-action-title">Share on LinkedIn</span>
										<span class="share-action-subtitle">Share with your network</span>
									</span>
								</span>
								<span class="share-action-cta share-action-cta-linkedin" data-cta><span
										class="share-action-cta-label">Share</span></span>
							</button>

							<button type="button" class="share-action-row" data-share-google-photos hidden>
								<span class="share-action-left">
									<span class="share-option-icon share-option-icon-google-photos is-brand">${iconGooglePhotos}</span>
									<span class="share-action-text">
										<span class="share-action-title">Google Photos</span>
										<span class="share-action-subtitle" data-google-photos-subtitle>Send to your Parascene album</span>
									</span>
								</span>
								<span class="share-action-cta share-action-cta-google-photos" data-cta><span class="share-action-cta-label">Send</span></span>
							</button>
			
							<button type="button" class="share-action-row" data-share-vynly hidden>
								<span class="share-action-left">
									<span class="share-option-icon share-option-icon-vynly is-brand">${iconShare}</span>
									<span class="share-action-text">
										<span class="share-action-title">Share on Vynly</span>
										<span class="share-action-subtitle">Cross-post to vynly.co</span>
									</span>
								</span>
								<span class="share-action-cta share-action-cta-vynly" data-cta><span
										class="share-action-cta-label">Post</span></span>
							</button>
			
							<button type="button" class="share-action-row" data-share-sms>
								<span class="share-action-left">
									<span class="share-option-icon">${iconSms}</span>
									<span class="share-action-text">
										<span class="share-action-title">Text message</span>
										<span class="share-action-subtitle">Send via Messages</span>
									</span>
								</span>
								<span class="share-action-cta" data-cta><span class="share-action-cta-label">Send</span></span>
							</button>
			
							<button type="button" class="share-action-row" data-share-email>
								<span class="share-action-left">
									<span class="share-option-icon">${iconEmail}</span>
									<span class="share-action-text">
										<span class="share-action-title">Email</span>
										<span class="share-action-subtitle">Send a message with the link</span>
									</span>
								</span>
								<span class="share-action-cta" data-cta><span class="share-action-cta-label">Send</span></span>
							</button>
			
							<button type="button" class="share-action-row" data-native-share hidden>
								<span class="share-action-left">
									<span class="share-option-icon">${iconShare}</span>
									<span class="share-action-text">
										<span class="share-action-title">Device Link Share</span>
										<span class="share-action-subtitle">Share the creation link via your device</span>
									</span>
								</span>
								<span class="share-action-cta" data-cta><span class="share-action-cta-label">Open</span></span>
							</button>

							<button type="button" class="share-action-row" data-share-image-file hidden>
								<span class="share-action-left">
									<span class="share-option-icon">${iconPicture}</span>
									<span class="share-action-text">
										<span class="share-action-title">Device Image Share</span>
										<span class="share-action-subtitle">Share the creation image file</span>
									</span>
								</span>
								<span class="share-action-cta" data-cta><span class="share-action-cta-label">Share</span></span>
							</button>
			
							<button type="button" class="share-action-row" data-qr-code>
								<span class="share-action-left">
									<span class="share-option-icon">${iconQrCode}</span>
									<span class="share-action-text">
										<span class="share-action-title">QR Code</span>
										<span class="share-action-subtitle">Scan to open link</span>
									</span>
								</span>
								<span class="share-action-cta" data-cta><span class="share-action-cta-label">Show</span></span>
							</button>
			
							<button type="button" class="share-action-row" data-open-watermarked hidden>
								<span class="share-action-left">
									<span class="share-option-icon">${iconPicture}</span>
									<span class="share-action-text">
								<span class="share-action-title">Download copy</span>
								<span class="share-action-subtitle" data-copy-subtitle aria-live="polite">Save and share anywhere</span>
									</span>
								</span>
							<span class="share-action-cta" data-cta><span class="share-action-cta-label">Download</span></span>
							</button>

							<button type="button" class="share-action-row" data-copy-link>
								<span class="share-action-left">
									<span class="share-option-icon">${iconLink}</span>
									<span class="share-action-text">
										<span class="share-action-title">Copy link</span>
										<span class="share-action-subtitle">Share it anywhere</span>
									</span>
								</span>
								<span class="share-action-cta" data-cta><span class="share-action-cta-label">Copy</span></span>
							</button>
						</div>
			
						<button type="button" class="share-modal-cancel" data-cancel>Cancel</button>
				</div>
			</dialog>

			<dialog class="app-dialog share-qr-dialog" data-qr-overlay aria-label="QR code">
				<header class="qr-modal-header"></header>
				<div class="qr-modal-body">
					<div class="qr-modal-svg-wrap" data-qr-content></div>
				</div>
			</dialog>
			<dialog class="app-dialog share-video-dialog" data-video-overlay aria-labelledby="share-video-title">
				<header class="app-dialog__header"><h2 id="share-video-title" class="app-dialog__title">Post video to Vynly</h2></header>
				<div class="app-dialog__body share-video-body">
					<p data-video-message>We’ll prepare your video and post it to Vynly. This may take a moment.</p>
					<p class="share-video-status" data-video-status role="status" aria-live="polite"></p>
					<p class="share-video-error" data-video-error role="alert" hidden></p>
					<div class="share-video-actions">
						<button type="button" class="btn-secondary" data-video-cancel>Cancel</button>
						<button type="button" class="btn-primary" data-video-confirm>Prepare and post</button>
						<a class="btn-primary" data-video-view href="#" target="_blank" rel="noopener noreferrer" hidden>View on Vynly</a>
					</div>
				</div>
			</dialog>
		`;

		const dialog = this.dialog;
		const shareHeader = dialog?.querySelector("header");
		if (dialog && shareHeader) {
			const dismiss = createModalDismissButton();
			dismiss.addEventListener("click", () => {
				if (!this._loading) this.close();
			});
			shareHeader.append(dismiss);
		}

		const qrDialog = this.qrDialog;
		const qrHeader = qrDialog?.querySelector(".qr-modal-header");
		if (qrDialog && qrHeader) {
			const qrDismiss = createModalDismissButton({ attrs: { "data-qr-close": "" } });
			qrDismiss.classList.add("qr-modal-close");
			qrDismiss.addEventListener("click", () => this.closeQrModal());
			qrHeader.append(qrDismiss);
		}
	}

	setupEventListeners() {
		document.addEventListener("open-share-modal", this.handleOpen);
		document.addEventListener("close-all-modals", this.handleCloseAllModals);

		const dialog = this.dialog;
		const cancelBtn = this.querySelector("[data-cancel]");
		const copyBtn = this.querySelector("[data-copy-link]");
		const openWatermarkedBtn = this.querySelector("[data-open-watermarked]");
		const qrBtn = this.querySelector("[data-qr-code]");
		const nativeBtn = this.querySelector("[data-native-share]");
		const shareImageFileBtn = this.querySelector("[data-share-image-file]");
		const googlePhotosBtn = this.querySelector("[data-share-google-photos]");
		const smsBtn = this.querySelector("[data-share-sms]");
		const emailBtn = this.querySelector("[data-share-email]");
		const xBtn = this.querySelector("[data-share-x]");
		const vynlyBtn = this.querySelector("[data-share-vynly]");
		const fbBtn = this.querySelector("[data-share-facebook]");
		const redditBtn = this.querySelector("[data-share-reddit]");
		const liBtn = this.querySelector("[data-share-linkedin]");

		dialog?.addEventListener("click", (e) => {
			if (e.target === dialog && !this._loading) this.close();
		});
		dialog?.addEventListener("close", this.handleDialogClose);
		dialog?.addEventListener("cancel", (e) => {
			if (this._loading) e.preventDefault();
		});
		if (cancelBtn) cancelBtn.addEventListener("click", () => this.close());

		if (copyBtn) copyBtn.addEventListener("click", (e) => void this.handleCopy(e.currentTarget));
		if (openWatermarkedBtn) openWatermarkedBtn.addEventListener("click", (e) => {
			if (this._vynlyVideo) void this.handleVideoDownloadCopy(e.currentTarget);
			else void this.handleDownloadCopy(e.currentTarget);
		});
		if (qrBtn) qrBtn.addEventListener("click", (e) => void this.handleQrCode(e.currentTarget));
		if (nativeBtn) nativeBtn.addEventListener("click", (e) => void this.handleNativeShare(e.currentTarget));
		if (shareImageFileBtn) {
			shareImageFileBtn.addEventListener("click", (e) => void this.handleShareImageFile(e.currentTarget));
		}
		if (googlePhotosBtn) {
			googlePhotosBtn.addEventListener("click", (e) => void this.handleShareGooglePhotos(e.currentTarget));
		}

		const qrDialog = this.qrDialog;
		qrDialog?.addEventListener("click", (e) => {
			if (e.target === qrDialog) this.closeQrModal();
		});
		qrDialog?.addEventListener("close", this.handleQrDialogClose);
		this.videoDialog?.querySelector("[data-video-cancel]")?.addEventListener("click", () => this.closeVideoDialog());
		this.videoDialog?.querySelector("[data-video-confirm]")?.addEventListener("click", () => void this.prepareVideoShare());
		this.videoDialog?.addEventListener("cancel", (e) => {
			if (this._videoPosting) e.preventDefault();
			else this._videoFlowId++;
		});
		this.videoDialog?.addEventListener("close", () => { this._videoFlowId++; });

		if (smsBtn) smsBtn.addEventListener("click", (e) => void this.handleSms(e.currentTarget));
		if (emailBtn) emailBtn.addEventListener("click", (e) => void this.handleEmail(e.currentTarget));
		if (xBtn) xBtn.addEventListener("click", (e) => void this.handleX(e.currentTarget));
		if (vynlyBtn) vynlyBtn.addEventListener("click", (e) => void this.handleVynly(e.currentTarget));
		if (fbBtn) fbBtn.addEventListener("click", (e) => void this.handleFacebook(e.currentTarget));
		if (redditBtn) redditBtn.addEventListener("click", (e) => void this.handleReddit(e.currentTarget));
		if (liBtn) liBtn.addEventListener("click", (e) => void this.handleLinkedIn(e.currentTarget));
	}

	handleDialogClose() {
		if (this._isOpen) this.close({ fromDialog: true });
	}

	handleQrDialogClose() {
		this._qrModalOpen = false;
		const content = this.querySelector("[data-qr-content]");
		if (content) content.innerHTML = "";
	}

	handleOpen(e) {
		const id = e.detail?.creationId ?? null;
		const vynlyShareEligible = e.detail?.vynlyShareEligible !== false;
		const vynlyVideo = e.detail?.vynlyVideo === true;
		const vynlyGroupImages = e.detail?.vynlyGroupImages === true;
		const vynlyConfigured = e.detail?.vynlyConfigured === true;
		const imageExportEligible = e.detail?.imageExportEligible === true;
		const isGroupCreation = e.detail?.isGroupCreation === true;
		this.open(id, { vynlyShareEligible, vynlyVideo, vynlyGroupImages, vynlyConfigured, imageExportEligible, isGroupCreation });
	}

	handleCloseAllModals() {
		this.close();
	}

	resetAllCtas() {
		const ctas = Array.from(this.querySelectorAll("[data-cta]"));
		for (const cta of ctas) {
			if (!(cta instanceof HTMLElement)) continue;
			this.setCtaState(cta, "");
			const defaultLabel = cta.dataset.defaultLabel || cta.textContent?.trim() || "";
			if (!cta.dataset.defaultLabel) cta.dataset.defaultLabel = defaultLabel;
			this.setCtaLabel(cta, cta.dataset.defaultLabel || defaultLabel);
		}
	}

	async open(creationId, options = {}) {
		this._creationId = creationId ?? null;
		this._shareUrl = null;
		this._openRequestId++;
		const openGen = this._openRequestId;
		this._vynlyShareEligible = options.vynlyShareEligible !== false;
		this._vynlyVideo = options.vynlyVideo === true;
		this._preparedVideoUrl = null;
		this._vynlyPostedUrl = null;
		this._vynlyPosted = false;
		this._imageExportEligible = options.imageExportEligible === true;
		const watermarkedRow = this.querySelector("[data-open-watermarked]");
		if (watermarkedRow) watermarkedRow.hidden = !(this._imageExportEligible || this._vynlyVideo);
		this._isGroupCreation = options.isGroupCreation === true;
		this._vynlyGroupImages = options.vynlyGroupImages === true;
		this.resetAllCtas();
		for (const selector of ["[data-open-watermarked]", "[data-share-vynly]"]) {
			const row = this.querySelector(selector);
			if (row) delete row.dataset.busy;
		}
		const copyCta = this.getCtaEl(watermarkedRow);
		const copySubtitle = watermarkedRow?.querySelector("[data-copy-subtitle]");
		if (copySubtitle) copySubtitle.textContent = "Save and share anywhere";
		if (copyCta) {
			copyCta.dataset.defaultLabel = this._vynlyVideo ? "Open" : "Download";
			this.setCtaLabel(copyCta, copyCta.dataset.defaultLabel);
		}

		const vynlyRow = this.querySelector("[data-share-vynly]");
		if (this._isGroupCreation) {
			this.hideSingleImageShareRows();
			if (vynlyRow instanceof HTMLButtonElement) {
				vynlyRow.hidden = !this._vynlyGroupImages || this._vynlyShareEligible === false || options.vynlyConfigured !== true;
			}
		} else if (vynlyRow instanceof HTMLButtonElement) {
			if (this._vynlyShareEligible === false) vynlyRow.hidden = true;
			else if (typeof options.vynlyConfigured === "boolean") vynlyRow.hidden = !options.vynlyConfigured;
			else vynlyRow.hidden = true;
		}

		this._isOpen = true;
		const dialog = this.dialog;
		if (dialog && !dialog.open && typeof dialog.showModal === "function") dialog.showModal();
		this.updateButtons();
		// Status checks fill rows that were not already known. They must not hold the dialog closed.
		if (!this._isGroupCreation && openGen === this._openRequestId) {
			if (this._vynlyShareEligible !== false && typeof options.vynlyConfigured !== "boolean") {
				void this.refreshVynlyRowVisibility();
			}
			void this.refreshGooglePhotosRowVisibility();
		}
	}

	close(opts = {}) {
		this.closeVideoDialog();
		this.closeQrModal();
		this._isOpen = false;
		this._loading = false;
		this._creationId = null;
		this._shareUrl = null;
		this._openRequestId++;
		this._vynlyStatusRequestId++;
		this._googlePhotosStatusRequestId++;
		this._vynlyShareEligible = true;
		this._vynlyVideo = false;
		this._preparedVideoUrl = null;
		this._vynlyPostedUrl = null;
		this._vynlyPosted = false;
		this._googlePhotosConfigured = false;
		this._googlePhotosRowState = "hidden";
		this._googlePhotosAuthMessage = "";
		this._imageExportEligible = false;
		this._isGroupCreation = false;
		this._vynlyGroupImages = false;
		const dialog = this.dialog;
		if (!opts.fromDialog && dialog?.open && typeof dialog.close === "function") {
			dialog.close();
		}
		this.resetAllCtas();
		for (const selector of ["[data-open-watermarked]", "[data-share-vynly]"]) {
			const row = this.querySelector(selector);
			if (row) delete row.dataset.busy;
		}
	}

	hideSingleImageShareRows() {
		for (const selector of [
			"[data-share-image-file]",
			"[data-open-watermarked]",
			"[data-share-google-photos]"
		]) {
			const row = this.querySelector(selector);
			if (row instanceof HTMLElement) {
				row.hidden = true;
			}
		}
		if (!this._vynlyGroupImages) {
			const vynlyRow = this.querySelector("[data-share-vynly]");
			if (vynlyRow instanceof HTMLElement) vynlyRow.hidden = true;
		}
	}

	updateButtons() {
		const nativeBtn = this.querySelector("[data-native-share]");
		if (nativeBtn instanceof HTMLButtonElement) {
			nativeBtn.hidden = typeof navigator.share !== "function";
		}
		if (this._isGroupCreation) {
			this.hideSingleImageShareRows();
			return;
		}
		const shareImageFileBtn = this.querySelector("[data-share-image-file]");
		if (shareImageFileBtn instanceof HTMLButtonElement) {
			const showImageFile = this._imageExportEligible && canShareImageFiles();
			shareImageFileBtn.hidden = !showImageFile;
		}
		const googlePhotosBtn = this.querySelector("[data-share-google-photos]");
		if (googlePhotosBtn instanceof HTMLButtonElement) {
			const showGoogle = this._googlePhotosConfigured && this._imageExportEligible;
			googlePhotosBtn.hidden = !showGoogle;
			this.applyGooglePhotosRowState();
		}
	}

	async refreshGooglePhotosRowVisibility() {
		const row = this.querySelector("[data-share-google-photos]");
		if (!(row instanceof HTMLButtonElement)) return;

		row.hidden = true;
		this._googlePhotosRowState = "hidden";
		this._googlePhotosAuthMessage = "";
		if (this._isGroupCreation || !this._imageExportEligible) return;

		const requestId = ++this._googlePhotosStatusRequestId;
		try {
			const res = await fetch("/api/google-photos/status", { credentials: "include" });
			if (requestId !== this._googlePhotosStatusRequestId) return;
			if (!res.ok) return;
			const data = await res.json().catch(() => null);
			if (requestId !== this._googlePhotosStatusRequestId) return;
			this._googlePhotosConfigured = data && data.configured === true;
			this._googlePhotosRowState = googlePhotosRowStateFromStatus(data);
			this._googlePhotosAuthMessage = googlePhotosAuthMessageFromPayload(
				data,
				"Your Google Photos connection expired. Reconnect to send photos."
			);
			row.hidden = !(this._googlePhotosConfigured && this._imageExportEligible);
			this.applyGooglePhotosRowState();
		} catch {
			// ignore
		}
	}

	applyGooglePhotosRowState() {
		const row = this.querySelector("[data-share-google-photos]");
		if (!(row instanceof HTMLButtonElement)) return;

		const subtitle = row.querySelector("[data-google-photos-subtitle]");
		const cta = row.querySelector(".share-action-cta-label");
		const state = this._googlePhotosRowState;

		row.classList.remove("share-action-row--gp-reconnect", "share-action-row--gp-connect");
		row.dataset.gpState = state;

		if (state === "reconnect") {
			row.classList.add("share-action-row--gp-reconnect");
			if (subtitle) subtitle.textContent = this._googlePhotosAuthMessage;
			if (cta) cta.textContent = "Reconnect";
			return;
		}

		if (state === "connect") {
			row.classList.add("share-action-row--gp-connect");
			if (subtitle) subtitle.textContent = "Connect to send photos to your Parascene album";
			if (cta) cta.textContent = "Connect";
			return;
		}

		if (subtitle) subtitle.textContent = "Send to your Parascene album";
		if (cta) cta.textContent = "Send";
	}

	async refreshVynlyRowVisibility() {
		const row = this.querySelector("[data-share-vynly]");
		if (!(row instanceof HTMLButtonElement)) return;

		row.hidden = true;
		if ((this._isGroupCreation && !this._vynlyGroupImages) || this._vynlyShareEligible === false) {
			return;
		}

		const requestId = ++this._vynlyStatusRequestId;

		try {
			const res = await fetch("/api/vynly/status", { credentials: "include" });
			if (requestId !== this._vynlyStatusRequestId) return;
			if (!res.ok) return;
			const data = await res.json().catch(() => null);
			if (requestId !== this._vynlyStatusRequestId) return;
			if (data && data.configured === true) {
				row.hidden = false;
			}
		} catch {
			// ignore
		}
	}

	getCtaEl(buttonEl) {
		if (!(buttonEl instanceof HTMLElement)) return null;
		return buttonEl.querySelector("[data-cta]");
	}

	setCtaLabel(ctaEl, label) {
		if (!(ctaEl instanceof HTMLElement)) return;
		const labelEl = ctaEl.querySelector(".share-action-cta-label");
		if (labelEl) labelEl.textContent = String(label || "");
	}

	setCtaState(ctaEl, state) {
		if (!(ctaEl instanceof HTMLElement)) return;
		if (!state) {
			ctaEl.removeAttribute("data-state");
			ctaEl.removeAttribute("aria-busy");
			return;
		}
		ctaEl.setAttribute("data-state", String(state));
		if (state === "loading") ctaEl.setAttribute("aria-busy", "true");
		else ctaEl.removeAttribute("aria-busy");
	}

	async runCtaAction(buttonEl, fn, opts = {}) {
		const btn = buttonEl instanceof HTMLButtonElement ? buttonEl : null;
		if (!btn) return;
		if (btn.dataset.busy === "1") return;
		btn.dataset.busy = "1";

		const cta = this.getCtaEl(btn);
		const defaultLabel = cta?.dataset?.defaultLabel || cta?.textContent?.trim() || "";
		if (cta && !cta.dataset.defaultLabel) cta.dataset.defaultLabel = defaultLabel;

		const resetMs = Number.isFinite(opts.resetMs) ? opts.resetMs : 1200;
		const successLabel = typeof opts.successLabel === "string" ? opts.successLabel : defaultLabel;
		const errorLabel = typeof opts.errorLabel === "string" ? opts.errorLabel : "Failed";

		try {
			if (cta) {
				this.setCtaLabel(cta, defaultLabel);
				this.setCtaState(cta, "loading");
			}
			await fn();
			if (cta) {
				this.setCtaState(cta, "");
				this.setCtaLabel(cta, successLabel);
			}
		} catch (err) {
			if (cta) {
				this.setCtaState(cta, "");
				this.setCtaLabel(cta, errorLabel);
			}
		} finally {
			const t = setTimeout(() => {
				if (cta) {
					this.setCtaState(cta, "");
					this.setCtaLabel(cta, cta.dataset.defaultLabel || defaultLabel);
				}
				if (btn) delete btn.dataset.busy;
				this._ctaTimers.delete(t);
			}, resetMs);
			this._ctaTimers.add(t);
		}
	}

	async ensureShareUrl() {
		if (this._shareUrl) return this._shareUrl;
		const creationId = Number(this._creationId);
		if (!Number.isFinite(creationId) || creationId <= 0) {
			throw new Error("Invalid creation");
		}

		const requestId = this._openRequestId;
		this._loading = true;
		try {
			const res = await fetch(`/api/create/images/${creationId}/share`, {
				method: "POST",
				credentials: "include"
			});
			if (!res.ok) {
				const data = await res.json().catch(() => null);
				throw new Error((data && data.error) ? String(data.error) : "Failed to create share link");
			}
			const data = await res.json().catch(() => null);
			const url = typeof data?.url === "string" ? data.url.trim() : "";
			if (!url) throw new Error("Failed to create share link");
			if (requestId !== this._openRequestId) throw new Error("Stale");
			this._shareUrl = url;
			return url;
		} finally {
			this._loading = false;
		}
	}

	shareMessage(url) {
		return `Check this out on Parascene: ${url}\n\nCreate your own for free (your friend may be rewarded if you join after viewing).`;
	}

	closeQrModal() {
		const qrDialog = this.qrDialog;
		if (qrDialog?.open && typeof qrDialog.close === "function") {
			if (qrDialog.contains(document.activeElement)) {
				const qrTrigger = this.querySelector("[data-qr-code]");
				if (qrTrigger instanceof HTMLElement) qrTrigger.focus();
			}
			qrDialog.close();
		} else {
			this.handleQrDialogClose();
		}
	}

	async handleQrCode(buttonEl) {
		await this.runCtaAction(buttonEl, async () => {
			const url = await this.ensureShareUrl();
			const res = await fetch(`/api/qr?url=${encodeURIComponent(url)}`);
			if (!res.ok) throw new Error("Failed to load QR code");
			const svgText = await res.text();
			const content = this.querySelector("[data-qr-content]");
			if (!content) return;
			content.innerHTML = svgText;
			this._qrModalOpen = true;
			const qrDialog = this.qrDialog;
			if (qrDialog && !qrDialog.open && typeof qrDialog.showModal === "function") {
				qrDialog.showModal();
			}
		}, { successLabel: "Show", errorLabel: "Failed", resetMs: 800 });
	}

	async handleCopy(buttonEl) {
		await this.runCtaAction(buttonEl, async () => {
			const url = await this.ensureShareUrl();
			const ok = await copyTextToClipboard(url);
			if (!ok) throw new Error("Copy failed");
		}, { successLabel: "Copied", errorLabel: "Copy failed", resetMs: 1600 });
	}

	async handleDownloadCopy(buttonEl) {
		await this.runCtaAction(buttonEl, async () => {
			const creationId = Number(this._creationId);
			if (!Number.isFinite(creationId) || creationId <= 0) {
				throw new Error("Invalid creation");
			}
			downloadShareUrl(`/api/create/images/${creationId}/watermarked?download=1`);
		}, { successLabel: "Downloading", errorLabel: "Failed", resetMs: 1200 });
	}

	async handleVideoDownloadCopy(buttonEl) {
		if (!(buttonEl instanceof HTMLButtonElement) || buttonEl.dataset.busy) return;
		if (this._preparedVideoUrl) {
			openPreparedVideo(this._preparedVideoUrl);
			return;
		}
		const creationId = Number(this._creationId);
		if (!Number.isFinite(creationId) || creationId <= 0) return;
		const requestId = this._openRequestId;
		const current = () => this._isOpen && requestId === this._openRequestId && Number(this._creationId) === creationId;
		const cta = this.getCtaEl(buttonEl);
		const subtitle = buttonEl.querySelector("[data-copy-subtitle]");
		buttonEl.dataset.busy = String(requestId);
		this.setCtaState(cta, "loading");
		if (subtitle) subtitle.textContent = "Preparing your copy…";
		try {
			const job = await this.prepareWatermarkedVideo(creationId, current);
			if (!current() || !job) return;
			const url = this.watermarkedVideoUrl(job.url);
			this._preparedVideoUrl = url;
			if (subtitle) subtitle.textContent = "Ready to open and save";
			openPreparedVideo(url);
		} catch (error) {
			if (current() && subtitle) subtitle.textContent = error?.message || "Could not prepare your copy. Try again.";
		} finally {
			if (current()) this.setCtaState(cta, "");
			if (buttonEl.dataset.busy === String(requestId)) delete buttonEl.dataset.busy;
		}
	}

	async handleNativeShare(buttonEl) {
		await this.runCtaAction(buttonEl, async () => {
			const url = await this.ensureShareUrl();
			if (typeof navigator.share !== "function") return;
			await navigator.share({
				title: "Parascene",
				text: "A creation on Parascene",
				url
			});
		}, { resetMs: 900 });
	}

	async handleShareImageFile(buttonEl) {
		await this.runCtaAction(buttonEl, async () => {
			const creationId = Number(this._creationId);
			if (!Number.isFinite(creationId) || creationId <= 0) {
				throw new Error("Invalid creation");
			}
			if (!canShareImageFiles()) {
				throw new Error("Not supported on this device");
			}

			const res = await fetch(`/api/create/images/${creationId}/image`, {
				credentials: "include"
			});
			if (!res.ok) {
				const data = await res.json().catch(() => null);
				throw new Error(
					(data && data.error) ? String(data.error) : "Failed to load image"
				);
			}

			const blob = await res.blob();
			const contentType = blob.type || res.headers.get("Content-Type") || "image/png";
			const fromHeader = parseFilenameFromContentDisposition(res.headers.get("Content-Disposition"));
			const fallbackName = `parascene-${creationId}${extensionForImageContentType(contentType)}`;
			const file = new File([blob], fromHeader || fallbackName, { type: contentType });

			if (typeof navigator.canShare === "function" && !navigator.canShare({ files: [file] })) {
				throw new Error("Not supported on this device");
			}

			try {
				await navigator.share({ files: [file] });
			} catch (err) {
				if (isShareAbortError(err)) return;
				throw err;
			}
		}, { resetMs: 900 });
	}

	async handleShareGooglePhotos(buttonEl) {
		if (this._googlePhotosRowState === "reconnect") {
			window.location.href = googlePhotosReconnectUrl();
			return;
		}
		if (this._googlePhotosRowState === "connect") {
			window.location.href = googlePhotosReconnectUrl("/integrations");
			return;
		}

		await this.runCtaAction(buttonEl, async () => {
			const creationId = Number(this._creationId);
			if (!Number.isFinite(creationId) || creationId <= 0) {
				throw new Error("Invalid creation");
			}

			const res = await fetch("/api/google-photos/upload", {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ creationId })
			});
			const data = await res.json().catch(() => null);
			if (!res.ok) {
				if (isGooglePhotosReconnectPayload(data)) {
					this._googlePhotosRowState = "reconnect";
					this._googlePhotosAuthMessage = googlePhotosAuthMessageFromPayload(
						data,
						"Your Google Photos connection expired. Reconnect to send photos."
					);
					this.applyGooglePhotosRowState();
					return;
				}
				throw new Error(
					(data && (data.message || data.error)) ? String(data.message || data.error) : "Upload failed"
				);
			}
		}, { successLabel: "Sent", errorLabel: "Failed", resetMs: 1100 });
	}

	async handleSms(buttonEl) {
		await this.runCtaAction(buttonEl, async () => {
			const url = await this.ensureShareUrl();
			window.location.href = buildSmsHref(this.shareMessage(url));
		}, { resetMs: 900 });
	}

	async handleEmail(buttonEl) {
		await this.runCtaAction(buttonEl, async () => {
			const url = await this.ensureShareUrl();
			const subject = "Parascene";
			const body = this.shareMessage(url);
			window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
		}, { resetMs: 900 });
	}

	async handleX(buttonEl) {
		await this.runCtaAction(buttonEl, async () => {
			const url = await this.ensureShareUrl();
			const hashtags = "parascene";
			openShareUrl(
				`https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&hashtags=${encodeURIComponent(hashtags)}`
			);
		}, { resetMs: 900 });
	}

	async handleVynly(buttonEl) {
		if (this._vynlyShareEligible === false) return;
		if (this._vynlyVideo) {
			if (this._vynlyPostedUrl) {
				openShareUrl(this._vynlyPostedUrl);
				return;
			}
			if (this._vynlyPosted) return;
			if (!(buttonEl instanceof HTMLButtonElement) || buttonEl.dataset.busy) return;
			const creationId = Number(this._creationId);
			const requestId = this._openRequestId;
			const cta = this.getCtaEl(buttonEl);
			buttonEl.dataset.busy = String(requestId);
			this.setCtaState(cta, "loading");
			this.openVideoDialog();
			try {
				await this.prepareVideoShare();
			} finally {
				if (this._isOpen && requestId === this._openRequestId && creationId === Number(this._creationId)) {
					this.setCtaState(cta, "");
					this.setCtaLabel(cta, this._vynlyPostedUrl ? "View on Vynly" : this._vynlyPosted ? "Posted" : "Post");
				}
				if (buttonEl.dataset.busy === String(requestId)) delete buttonEl.dataset.busy;
			}
			return;
		}
		await this.runCtaAction(
			buttonEl,
			async () => {
				const creationId = Number(this._creationId);
				if (!Number.isFinite(creationId) || creationId <= 0) {
					throw new Error("Invalid creation");
				}

				const res = await fetch("/api/vynly/share-from-creation", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					credentials: "include",
					body: JSON.stringify({ creationId })
				});
				const data = await res.json().catch(() => null);
				if (!res.ok) {
					throw new Error(
						(data && (data.error || data.message)) ? String(data.error || data.message) : "Vynly share failed"
					);
				}
				if (typeof data?.openUrl === "string" && data.openUrl.trim()) openShareUrl(data.openUrl.trim());
			},
			{ successLabel: "Posted", errorLabel: "Failed", resetMs: 1600 }
		);
	}

	openVideoDialog() {
		const dialog = this.videoDialog;
		if (!dialog) return;
		this._videoFlowId++;
		this._videoPosting = false;
		this.setVideoDialogState({ status: "", error: "", busy: false });
		const message = dialog.querySelector("[data-video-message]");
		if (message) message.textContent = "We’ll prepare your video and post it to Vynly. This may take a moment.";
		if (!dialog.open && typeof dialog.showModal === "function") dialog.showModal();
	}

	closeVideoDialog() {
		if (this._videoPosting) return;
		this._videoFlowId++;
		const dialog = this.videoDialog;
		if (dialog?.open) dialog.close();
	}

	setVideoDialogState({ status, error, busy, postedUrl, posted = false }) {
		const dialog = this.videoDialog;
		if (!dialog) return;
		dialog.toggleAttribute("data-busy", Boolean(busy));
		const statusEl = dialog.querySelector("[data-video-status]");
		const errorEl = dialog.querySelector("[data-video-error]");
		const confirm = dialog.querySelector("[data-video-confirm]");
		const cancel = dialog.querySelector("[data-video-cancel]");
		const view = dialog.querySelector("[data-video-view]");
		if (statusEl) statusEl.textContent = status || "";
		if (errorEl) { errorEl.textContent = error || ""; errorEl.hidden = !error; }
		if (confirm) { confirm.disabled = Boolean(busy); confirm.hidden = Boolean(busy || postedUrl || posted); confirm.textContent = error ? "Try again" : "Prepare and post"; }
		if (cancel) { cancel.disabled = this._videoPosting; cancel.textContent = postedUrl || posted ? "Close" : "Cancel"; }
		if (view) { view.hidden = !postedUrl; if (postedUrl) view.href = postedUrl; }
	}

	async videoRequest(url, options) {
		const res = await fetch(url, { credentials: "include", ...options });
		const data = await res.json().catch(() => null);
		if (!res.ok) throw new Error(String(data?.error || data?.message || "Video preparation failed"));
		return data;
	}

	async prepareWatermarkedVideo(creationId, current) {
		const started = await this.videoRequest(`/api/create/images/${creationId}/watermarked-video/prepare`, { method: "POST" });
		if (!current()) return null;
		const jobId = String(started?.id || "");
		if (!jobId) throw new Error("Video preparation did not start");
		const deadline = Date.now() + 5 * 60_000;
		for (;;) {
			if (!current()) return null;
			const job = await this.videoRequest(`/api/create/watermarked-video/${encodeURIComponent(jobId)}`);
			if (!current()) return null;
			if (job?.status === "ready") return { ...job, id: jobId };
			if (job?.status === "failed") throw new Error(String(job.error || "Could not prepare this video"));
			if (Date.now() > deadline) throw new Error("Video preparation took too long. Please try again.");
			await new Promise((resolve) => setTimeout(resolve, 1500));
		}
	}

	watermarkedVideoUrl(rawUrl) {
		const url = new URL(String(rawUrl || ""));
		const allowedHost = (url.protocol === "https:" && ["sh.parascene.com", "beta-sh.parascene.com"].includes(url.hostname)) ||
			(url.protocol === "http:" && url.hostname === window.location.hostname && ["localhost", "127.0.0.1"].includes(url.hostname));
		if (!allowedHost || !url.pathname.startsWith("/api/share/watermarked-video/")) throw new Error("Video link is unavailable");
		return url.href;
	}

	async prepareVideoShare() {
		const creationId = Number(this._creationId);
		if (!Number.isFinite(creationId) || creationId <= 0) return;
		const flow = ++this._videoFlowId;
		const current = () => flow === this._videoFlowId && this.videoDialog?.open;
		try {
			this.setVideoDialogState({ status: "Preparing your video…", error: "", busy: true });
			const job = await this.prepareWatermarkedVideo(creationId, current);
			if (!current() || !job) return;
			this._videoPosting = true;
			this.setVideoDialogState({ status: "Posting to Vynly…", error: "", busy: true });
			const data = await this.videoRequest("/api/vynly/share-from-creation", {
				method: "POST", headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ creationId, preparedVideoId: job.id })
			});
			if (!current()) return;
			let postedUrl = null;
			try {
				const url = new URL(String(data?.openUrl || ""));
				if (url.protocol === "https:" && url.hostname === "vynly.co" && /^\/p\/[^/]+\/?$/.test(url.pathname)) postedUrl = url.href;
			} catch { /* no direct post URL */ }
			this._vynlyPostedUrl = postedUrl;
			this._vynlyPosted = true;
			if (postedUrl) {
				const row = this.querySelector("[data-share-vynly]");
				this.setCtaState(this.getCtaEl(row), "");
				this.setCtaLabel(this.getCtaEl(row), "View on Vynly");
			}
			this.setVideoDialogState({ status: postedUrl ? "Your video is live on Vynly." : "Posted to Vynly. A direct post link was not returned.", error: "", busy: false, posted: true, postedUrl });
		} catch (err) {
			if (current()) this.setVideoDialogState({ status: "", error: err?.message || "Vynly share failed", busy: false });
		} finally {
			this._videoPosting = false;
			const cancel = this.videoDialog?.querySelector("[data-video-cancel]");
			if (cancel) cancel.disabled = false;
		}
	}

	async handleFacebook(buttonEl) {
		await this.runCtaAction(buttonEl, async () => {
			const url = await this.ensureShareUrl();
			openShareUrl(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`);
		}, { resetMs: 900 });
	}

	async handleReddit(buttonEl) {
		await this.runCtaAction(buttonEl, async () => {
			const url = await this.ensureShareUrl();
			const title = "Parascene";
			openShareUrl(`https://www.reddit.com/submit?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}`);
		}, { resetMs: 900 });
	}

	async handleLinkedIn(buttonEl) {
		await this.runCtaAction(buttonEl, async () => {
			const url = await this.ensureShareUrl();
			openShareUrl(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`);
		}, { resetMs: 900 });
	}
}

customElements.define("app-modal-share", AppModalShare);
