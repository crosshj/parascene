import { importMediaFromUrl } from '../../shared/importMedia.js';
import { importAudioFile } from '../../shared/importAudioFile.js';
import { importAudioUrl } from '../../shared/importAudioUrl.js';
import { importVideo } from '../../shared/importVideo.js';

export function importCreationMedia(intent, { creationToken }) {
 if (intent.provider === 'audio_file') return importAudioFile(intent.file, { creationToken, onStatus: intent.onStatus, poster: intent.poster });
 if (intent.provider === 'audio_url') return importAudioUrl(intent, { creationToken });
 if (intent.provider === 'video_file' || intent.provider === 'video_url') return importVideo(intent, { creationToken });
 intent.onStatus?.('Importing…');
 return importMediaFromUrl(intent.provider, intent.url, { creationToken });
}
