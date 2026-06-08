
export type UserRole = "ADMIN" | "USER";
export interface User{
    id:number,
    name:string,
    email:string,
    password:string;
    role:UserRole;
    is_email_verified: boolean;
    email_verified_at?: Date | null;

}

export type PublicUser = Omit<User, "password">;
