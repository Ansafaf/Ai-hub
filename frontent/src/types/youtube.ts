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
