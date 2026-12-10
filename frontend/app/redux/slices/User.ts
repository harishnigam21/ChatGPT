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
  preferences: UserPreferences;
}

export interface UserPreferences {
  showMessageNavigator: boolean;
  theme: ThemePreference;
}

export type ThemePreference = "system" | "light" | "dark";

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
    setUserPreferences: (state, action: PayloadAction<Partial<UserPreferences>>) => {
      if (state.userInfo) {
        state.userInfo.preferences = {
          showMessageNavigator: state.userInfo.preferences?.showMessageNavigator ?? true,
          theme: state.userInfo.preferences?.theme ?? "system",
          ...action.payload,
        };
      }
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
export const { setUser, setUserPreferences, setLoginStatus } = UserSlice.actions;
export default UserSlice.reducer;
