-keep class org.vosk.** { *; }
-keep class org.vosk.android.** { *; }
-keep class com.sun.jna.** { *; }
-keepclassmembers class * extends com.sun.jna.** {
  public *;
}
-keepclassmembers class * extends com.sun.jna.Structure { *; }
-dontwarn java.awt.**
