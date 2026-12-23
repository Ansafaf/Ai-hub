export interface Video {
  id: string;
  title: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string | null;
  views: string | null;
  thumbnail: string | null;
}

export interface VideoPage {
  items: Video[];
  nextPageToken?: string;
  prevPageToken?: string;
}

export interface Channel {
  id: string;
  title: string;
  videos: Video[];
}

// Only fields used by the application are mapped from Data API v3.
export interface VideoResource {
  id: string;
  snippet?: {
    title: string;
    channelId: string;
    channelTitle: string;
    publishedAt?: string;
    thumbnails?: Record<string, { url: string }>;
  };
  statistics?: { viewCount?: string };
  status?: { embeddable?: boolean; privacyStatus?: string; uploadStatus?: string };
}

export interface ChannelResource {
  id: string;
  snippet?: { title?: string };
  contentDetails?: { relatedPlaylists?: { uploads?: string } };
}

export interface ListResponse<T> {
  items: T[];
  nextPageToken?: string;
  prevPageToken?: string;
}
