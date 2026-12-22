import { useState, useEffect } from "react";
import { read, save } from "../utils/storage";
export function useTheme() {
  const [light, setLight] = useState(() => read<boolean>("light", false));
  useEffect(() => {
    save("light", light);
  }, [light]);
  return { light, setLight };
}
