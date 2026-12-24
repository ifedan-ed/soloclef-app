// What the app is called on this phone. On Android it is Quillcite (Google
// Play's listing, since store version 1.2.4); on the iPhone, and in the
// browser build, it is Soloclef. The launcher's name is native:
// plugins/withAndroidName.js on Android, app.json's "name" on the iPhone.
//
// The server is Soloclef everywhere. A sentence about the server says
// "Soloclef server" on Android, where a bare "Soloclef" would name something
// the person has never seen; on the iPhone the two share one name.
//
// Only words people read come from here. Header names, storage keys, the
// soloclef:// scheme and everything else on the wire stay as they are.
import { Platform } from "react-native";

const ANDROID = Platform.OS === "android";

/** The app's name. */
export const APP_NAME = ANDROID ? "Quillcite" : "Soloclef";

/** The app's name in a problem report's subject. */
export const REPORT_NAME = ANDROID ? "Quillcite" : "Soloclef Notes";

/** The server after "this": "against this Soloclef server". */
export const SERVER_NAME = ANDROID ? "Soloclef server" : "Soloclef";

/** The server the person signed in to, standing alone in a sentence: "Can't reach your Soloclef server". */
export const YOUR_SERVER = ANDROID ? "your Soloclef server" : "Soloclef";
