import { whitelist } from "./whitelist";
import { CorsOptions } from "cors";
const corsOptions: CorsOptions = {
  origin: (origin, callback) => {
    callback(null, !origin || whitelist.includes(origin));
  },
  optionsSuccessStatus: 200,
  credentials: true,
};

export default corsOptions;
