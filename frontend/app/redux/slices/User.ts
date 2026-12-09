import { createSlice, PayloadAction } from "@reduxjs/toolkit";

export interface User {
  _id: string;
  firstName: string;
  middleName?: string;
  lastName: string | null;
  pic: string | null;
  picFallback?: string | null;
  gender?: string;
  dob?: string;
  email: string;
}

export type LoginStatus =
  | "loading"
  | "unauthenticated"
  | "authenticated"
  | "expired"
  | "unavailable";

interface stateProps {
  userInfo: User | null;
  loginStatus: LoginStatus;
}

const initialState: stateProps = {
  userInfo: null,
  loginStatus: "loading",
};
const UserSlice = createSlice({
  name: "user",
  initialState,
  reducers: {
    setUser: (state, action: PayloadAction<User>) => {
      const data = action.payload;
      state.userInfo = data;
    },
    setLoginStatus: (
      state,
      action: PayloadAction<LoginStatus>,
    ) => {
      state.loginStatus = action.payload;
      if (action.payload !== "authenticated") state.userInfo = null;
    },
  },
});
export const { setUser, setLoginStatus } = UserSlice.actions;
export default UserSlice.reducer;
