// ===== Luana shop — ТОХИРГОО =====
// Энэ файлд зөвхөн доорх утгуудыг өөрчилнө.

// Firebase консолоос хуулсан тохиргоо (Project settings → Your apps → luana-shop-web).
// Анхаар: дэлгэцийн зургаас хуулсан тул apiKey-г консолоос дахин хуулж шалгаарай.
export const firebaseConfig = {
  apiKey: "AIzaSyCA_PtlCi7nIBpQveUHWsOUYWP7wkGTlfM",
  authDomain: "luana-shop.firebaseapp.com",
  projectId: "luana-shop",
  storageBucket: "luana-shop.firebasestorage.app",
  messagingSenderId: "107515654170",
  appId: "1:107515654170:web:80fe475ec1b834e788e1a3",
};

// Админ имэйл (Firebase Authentication дээр үүсгэсэн). firestore.rules дотор ч мөн адил бичнэ.
export const ADMIN_EMAIL = "mbadama976@gmail.com";

// Cloudinary (зураг хадгалах)
export const CLOUDINARY = {
  cloudName: "ajdyu7tq",
  uploadPreset: "luana_shop",
};

export const SHOP_NAME = "Luana shop";

// Telegram мэдэгдэл (шинэ захиалга ирэхэд утсанд чинь мессеж ирнэ)
// botToken: @BotFather-аас авсан токен, chatId: @userinfobot-оос авсан Id
export const TELEGRAM = {
  botToken: "9040799501:AAFu6nl1I2cK-EeE2hinPllkCWf6KWX2W-c",
  chatId: "9270673198",
};
