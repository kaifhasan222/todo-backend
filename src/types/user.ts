
export type UserRole = "ADMIN" | "USER";
export interface User{
    id:number,
    name:string,
    email:string,
    password:string;
    role:UserRole;

}

export type PublicUser = Omit<User, "password">;
