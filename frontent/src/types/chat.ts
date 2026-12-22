export interface Message {
  role: "user" | "assistant";
  content: string;
}
export interface Chat {
  id: string;
  title: string;
  updated: number;
  messages: Message[];
}
