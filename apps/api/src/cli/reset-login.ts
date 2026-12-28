import { resetLogin } from "../services/auth.js";

resetLogin();
console.log(
  "Login cleared and all devices signed out. Sales data is unchanged.\n" +
    "Open the merchant page on this computer to set a new owner password."
);
